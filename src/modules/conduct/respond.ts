import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { recordAudit } from "@/modules/audit/record";
import { removeStoredObjects, storeFile, toDocumentViews, type StoredFile, type UploadFile } from "./documents";
import type { ResponseInput } from "./schemas";
import { auditActor, authorizeStudent } from "./scope";
import { MAX_RESPONSE_FILES, type DocumentView, type ResponseView, type StudentCaseView } from "./shared";

/** A matter is visible to its student only once the institution has formally involved them (a response request exists). */
const SHARED = { requests: { some: {} } } satisfies Prisma.ConductCaseWhereInput;

const studentInclude = {
  requests: { orderBy: [{ requestedAt: "asc" }, { id: "asc" }], include: { response: true } },
  decisions: { where: { communicatedAt: { not: null } }, orderBy: [{ decidedAt: "desc" }, { id: "desc" }], take: 1 },
} satisfies Prisma.ConductCaseInclude;
type StudentRow = Prisma.ConductCaseGetPayload<{ include: typeof studentInclude }>;

async function toStudentView(row: StudentRow): Promise<StudentCaseView> {
  // Only documents the student authored or that staff explicitly shared, and never retired ones.
  // Who uploaded a staff document is not the student's business.
  const docs = (await toDocumentViews(await prisma.conductDocument.findMany({ where: { caseId: row.id, removedAt: null, OR: [{ kind: "RESPONSE_ATTACHMENT", studentId: row.studentId }, { sharedWithStudent: true }] }, orderBy: [{ uploadedAt: "asc" }, { id: "asc" }] }))).map((d): DocumentView => ({ ...d, uploadedBy: null, removedBy: null }));
  const attachments = (responseId: string) => docs.filter((d) => d.responseId === responseId);
  const decision = row.decisions[0];
  const actions = decision ? await prisma.conductAction.findMany({ where: { decisionId: decision.id }, orderBy: [{ recordedAt: "asc" }, { id: "asc" }], select: { kind: true, description: true, effectiveDate: true } }) : [];
  const open = row.requests.find((r) => r.status === "OPEN") ?? null;
  const requests = row.requests.map((r) => {
    const response: ResponseView | null = r.response ? { id: r.response.id, requestId: r.id, body: r.response.body, isLate: r.response.isLate, submittedAt: r.response.submittedAt, attachments: attachments(r.response.id) } : null;
    return {
      id: r.id,
      requestedAt: r.requestedAt,
      requestedBy: null,
      deadline: r.deadline,
      sharedSummary: r.sharedSummary,
      status: r.status,
      closedAt: r.closedAt,
      response,
    };
  });
  return {
    id: row.id,
    caseNumber: row.caseNumber,
    stage: decision ? "OUTCOME_COMMUNICATED" : open ? "RESPONSE_REQUESTED" : "RESPONSE_SUBMITTED",
    requests,
    evidence: docs.filter((d) => d.kind === "EVIDENCE"),
    canRespond: !!open && row.status === "AWAITING_RESPONSE",
    openRequestId: open?.id ?? null,
    outcome: decision?.communicatedAt
      ? {
          finding: decision.finding,
          message: decision.communicationText,
          communicatedAt: decision.communicatedAt,
          actions: actions.map((a) => ({ kind: a.kind, description: a.description, effectiveDate: a.effectiveDate })),
          documents: docs.filter((d) => d.kind === "DECISION_DOCUMENT"),
        }
      : null,
  };
}

/** The student's own matters that the institution has shared with them. Nothing about unshared cases is returned. */
export async function listMyCases(actor: Actor): Promise<StudentCaseView[]> {
  const scoped = await authorizeStudent(actor);
  const rows = await prisma.conductCase.findMany({ where: { studentId: scoped.userId, ...SHARED }, include: studentInclude, orderBy: [{ reportedAt: "desc" }, { id: "asc" }] });
  return Promise.all(rows.map(toStudentView));
}

/** Number of the student's matters waiting for their response (used for the profile notice). */
export async function countAwaitingMyResponse(actor: Actor): Promise<number> {
  const scoped = await authorizeStudent(actor).catch(() => null);
  if (!scoped) return 0;
  return prisma.conductCase.count({ where: { studentId: scoped.userId, status: "AWAITING_RESPONSE", requests: { some: { status: "OPEN" } } } });
}

export async function getMyCase(actor: Actor, id: string): Promise<StudentCaseView> {
  const scoped = await authorizeStudent(actor);
  const row = await prisma.conductCase.findFirst({ where: { id, studentId: scoped.userId, ...SHARED }, include: studentInclude });
  // Another student's case, or one not shared with this student, is indistinguishable from a missing one.
  if (!row) throw AppError.notFound("Case not found");
  return toStudentView(row);
}

const today = () => new Date(new Date().toISOString().slice(0, 10) + "T00:00:00.000Z");

/**
 * The student's written response, with up to three attachments. It is recorded with its own timestamp and never
 * overwritten: one response per request, and any further information is asked for with a new request. A response after the
 * deadline is accepted and flagged as late; the reviewing authority decides what that means.
 */
export async function submitResponse(actor: Actor, id: string, input: ResponseInput, files: UploadFile[] = []): Promise<StudentCaseView> {
  const scoped = await authorizeStudent(actor);
  if (files.length > MAX_RESPONSE_FILES) throw AppError.validation(`At most ${MAX_RESPONSE_FILES} files can be attached`);
  const row = await prisma.conductCase.findFirst({ where: { id, studentId: scoped.userId, ...SHARED }, select: { id: true, caseNumber: true, status: true, studentId: true } });
  if (!row) throw AppError.notFound("Case not found");
  const open = await prisma.conductResponseRequest.findFirst({ where: { caseId: id, status: "OPEN" } });
  if (!open || row.status !== "AWAITING_RESPONSE") throw AppError.conflict("No response is currently requested for this matter.");
  const late = !!open.deadline && today().getTime() > open.deadline.getTime();

  const stored: StoredFile[] = [];
  try {
    for (const file of files) stored.push(await storeFile(row.studentId, id, file));
    await prisma.$transaction(async (tx) => {
      // The request flips from OPEN exactly once, so a double submit cannot record two responses.
      const claimed = await tx.conductResponseRequest.updateMany({ where: { id: open.id, status: "OPEN" }, data: { status: "RESPONDED", closedAt: new Date() } });
      if (claimed.count !== 1) throw AppError.conflict("A response has already been submitted for this request.");
      const response = await tx.conductStudentResponse.create({ data: { caseId: id, requestId: open.id, studentId: row.studentId, body: input.body, isLate: late } });
      for (const f of stored) {
        await tx.conductDocument.create({ data: { id: f.id, caseId: id, kind: "RESPONSE_ATTACHMENT", responseId: response.id, studentId: row.studentId, fileName: f.fileName, contentType: f.contentType, size: f.size, storageKey: f.storageKey, uploadedById: actor.userId } });
      }
      const moved = await tx.conductCase.updateMany({ where: { id, status: "AWAITING_RESPONSE" }, data: { status: "RESPONSE_RECEIVED" } });
      if (moved.count !== 1) throw AppError.conflict("This matter is no longer awaiting a response.");
      await tx.conductEvent.create({ data: { caseId: id, action: "RESPONSE_SUBMITTED", fromStatus: "AWAITING_RESPONSE", toStatus: "RESPONSE_RECEIVED", details: { responseId: response.id, late, attachments: stored.length }, actorId: actor.userId } });
      await recordAudit(tx, { actor: auditActor(actor), action: "CONDUCT_RESPONSE_SUBMITTED", targetType: "CONDUCT", targetId: id, targetLabel: row.caseNumber, summary: "Student response submitted", changes: { studentId: row.studentId, responseId: response.id, late, attachments: stored.length } });
    });
  } catch (err) {
    await removeStoredObjects(stored.map((f) => f.storageKey));
    throw err;
  }
  return getMyCase(actor, id);
}

export type { DocumentView };
