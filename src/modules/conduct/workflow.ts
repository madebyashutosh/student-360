import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { recordAudit } from "@/modules/audit/record";
import { getCase } from "./cases";
import type { ActionInput, CloseInput, CommunicateInput, DecisionInput, NoteInput, ResponseRequestInput } from "./schemas";
import { auditActor, authorizeCase, type CaseAccess } from "./scope";
import { CASE_STATUS_LABELS, isDecidedStatus, type CaseDetail, type ConductCaseStatus, type ConductEventAction } from "./shared";

type Tx = Prisma.TransactionClient;

interface Loaded {
  id: string;
  caseNumber: string;
  status: ConductCaseStatus;
  studentId: string;
  reportedById: string;
  reviewerId: string | null;
}

async function load(actor: Actor, id: string): Promise<{ row: Loaded; access: CaseAccess }> {
  const row = await prisma.conductCase.findUnique({ where: { id }, select: { id: true, caseNumber: true, status: true, studentId: true, reportedById: true, reviewerId: true } });
  if (!row) throw AppError.notFound("Case not found");
  return { row, access: await authorizeCase(actor, row) };
}

/** A closed case is read-only for everyone; say so, rather than reporting a missing permission. */
const must = (allowed: boolean, status: ConductCaseStatus) => {
  if (allowed) return;
  throw status === "CLOSED" ? AppError.conflict("This case is closed and can no longer be changed.") : AppError.forbidden();
};

const wrongState = (action: string, status: ConductCaseStatus) => AppError.conflict(`${action} is not possible while the case is "${CASE_STATUS_LABELS[status]}".`);

/**
 * Moves the case to a new status only if it is still in the status that was read, so two reviewers cannot both act on
 * the same state. Writes the history event and the audit entry in the same transaction.
 */
async function transition(
  tx: Tx,
  actor: Actor,
  row: Loaded,
  to: ConductCaseStatus,
  event: { action: ConductEventAction; details?: Prisma.InputJsonValue },
  audit: { action: Parameters<typeof recordAudit>[1]["action"]; summary: string; changes?: Record<string, unknown> },
  data: Prisma.ConductCaseUpdateManyMutationInput = {},
): Promise<void> {
  const moved = await tx.conductCase.updateMany({ where: { id: row.id, status: row.status }, data: { ...data, status: to, updatedById: actor.userId } });
  if (moved.count !== 1) throw AppError.conflict("The case was changed by someone else. Reload and try again.");
  await tx.conductEvent.create({ data: { caseId: row.id, action: event.action, fromStatus: row.status, toStatus: to, details: event.details, actorId: actor.userId } });
  await recordAudit(tx, {
    actor: auditActor(actor),
    action: audit.action,
    targetType: "CONDUCT",
    targetId: row.id,
    targetLabel: row.caseNumber,
    summary: audit.summary,
    changes: { studentId: row.studentId, from: row.status, to, ...audit.changes },
  });
}

/** REPORTED → UNDER_REVIEW. Records who is reviewing; an unassigned case is assigned to the reviewer who starts it. */
export async function startReview(actor: Actor, id: string): Promise<CaseDetail> {
  const { row, access } = await load(actor, id);
  must(access.permissions.review, row.status);
  if (row.status !== "REPORTED") throw wrongState("Starting a review", row.status);
  await prisma.$transaction((tx) =>
    transition(tx, actor, row, "UNDER_REVIEW", { action: "REVIEW_STARTED" }, { action: "CONDUCT_REVIEW_STARTED", summary: "Conduct review started" }, row.reviewerId ? {} : { reviewerId: actor.userId, reviewerAssignedAt: new Date(), reviewerAssignedById: actor.userId }),
  );
  return getCase(actor, id, false);
}

/** Internal notes: review notes, and staff notes on the student's response. Never shown to the student. */
export async function addNote(actor: Actor, id: string, input: NoteInput): Promise<CaseDetail> {
  const { row, access } = await load(actor, id);
  must(access.permissions.review, row.status);
  if (row.status === "REPORTED") throw AppError.conflict("Start the review before adding notes.");
  await prisma.$transaction(async (tx) => {
    await tx.conductNote.create({ data: { caseId: id, kind: input.kind, body: input.body, authorId: actor.userId } });
    await tx.conductEvent.create({ data: { caseId: id, action: "NOTE_ADDED", details: { kind: input.kind }, actorId: actor.userId } });
    await recordAudit(tx, { actor: auditActor(actor), action: "CONDUCT_NOTE_ADDED", targetType: "CONDUCT", targetId: id, targetLabel: row.caseNumber, summary: "Conduct note added", changes: { studentId: row.studentId, kind: input.kind } });
  });
  return getCase(actor, id, false);
}

const REQUESTABLE: ConductCaseStatus[] = ["UNDER_REVIEW", "RESPONSE_RECEIVED", "DECISION_PENDING"];

/**
 * Formally invites the student to respond. `sharedSummary` is the only description of the matter the student sees, and only
 * the evidence listed in `documentIds` becomes visible to them. Nothing else about the case is disclosed.
 */
export async function requestResponse(actor: Actor, id: string, input: ResponseRequestInput): Promise<CaseDetail> {
  const { row, access } = await load(actor, id);
  must(access.permissions.review, row.status);
  if (!REQUESTABLE.includes(row.status)) throw wrongState("Requesting a response", row.status);
  if (input.documentIds.length) {
    const found = await prisma.conductDocument.count({ where: { id: { in: input.documentIds }, caseId: id, kind: "EVIDENCE", removedAt: null } });
    if (found !== new Set(input.documentIds).size) throw AppError.validation("Some of the selected evidence is not available in this case", [{ path: ["documentIds"], message: "Choose evidence from this case" }]);
  }
  await prisma.$transaction(async (tx) => {
    const created = await tx.conductResponseRequest.create({ data: { caseId: id, requestedById: actor.userId, deadline: input.deadline, sharedSummary: input.sharedSummary } });
    if (input.documentIds.length) await tx.conductDocument.updateMany({ where: { id: { in: input.documentIds }, caseId: id }, data: { sharedWithStudent: true } });
    await transition(tx, actor, row, "AWAITING_RESPONSE", { action: "RESPONSE_REQUESTED", details: { requestId: created.id, deadline: input.deadline?.toISOString().slice(0, 10) ?? null, sharedDocuments: input.documentIds.length } }, { action: "CONDUCT_RESPONSE_REQUESTED", summary: "Student response requested", changes: { requestId: created.id, deadline: input.deadline?.toISOString().slice(0, 10) ?? null } });
  });
  return getCase(actor, id, false);
}

/**
 * Marks the case ready for a decision. While a response is awaited this is possible only after the deadline has passed
 * (the student keeps their opportunity to respond); the open request is then closed without a response.
 */
export async function markReadyForDecision(actor: Actor, id: string): Promise<CaseDetail> {
  const { row, access } = await load(actor, id);
  must(access.permissions.review, row.status);
  if (!["UNDER_REVIEW", "RESPONSE_RECEIVED", "AWAITING_RESPONSE"].includes(row.status)) throw wrongState("Marking ready for decision", row.status);
  await prisma.$transaction(async (tx) => {
    if (row.status === "AWAITING_RESPONSE") {
      const open = await tx.conductResponseRequest.findFirst({ where: { caseId: id, status: "OPEN" } });
      const endOfDeadline = open?.deadline ? open.deadline.getTime() + 24 * 60 * 60 * 1000 : null;
      if (!open || endOfDeadline === null || Date.now() < endOfDeadline) throw AppError.conflict("The student's response is still awaited. The case can move to a decision after the response deadline has passed.");
      await tx.conductResponseRequest.update({ where: { id: open.id }, data: { status: "CLOSED", closedAt: new Date() } });
    }
    await transition(tx, actor, row, "DECISION_PENDING", { action: "MARKED_READY" }, { action: "CONDUCT_MARKED_READY", summary: "Conduct case marked ready for decision" });
  });
  return getCase(actor, id, false);
}

/**
 * Records the finding. The finding is the institution's decision, recorded by an authorized person who did not file the
 * report; it is never inferred from the report. CONFIRMED needs a student who was formally given the chance to respond.
 * A decision can be replaced (with a reason, keeping the earlier one) until it has been communicated to the student.
 */
export async function recordDecision(actor: Actor, id: string, input: DecisionInput): Promise<CaseDetail> {
  const { row, access } = await load(actor, id);
  must(access.permissions.decide, row.status);
  const revising = isDecidedStatus(row.status);
  if (row.status !== "DECISION_PENDING" && !revising) throw wrongState("Recording a decision", row.status);
  if (revising && !input.revisionReason?.trim()) throw AppError.validation("Give the reason for replacing the earlier decision", [{ path: ["revisionReason"], message: "Required when replacing a decision" }]);

  await prisma.$transaction(async (tx) => {
    if (revising) {
      const latest = await tx.conductDecision.findFirst({ where: { caseId: id }, orderBy: [{ decidedAt: "desc" }, { id: "desc" }] });
      if (latest?.communicatedAt) throw AppError.conflict("This decision has already been communicated to the student and can no longer be replaced.");
    }
    if (input.finding === "CONFIRMED") {
      const answered = await tx.conductResponseRequest.count({ where: { caseId: id, status: { not: "OPEN" } } });
      if (!answered) throw AppError.conflict("A finding can be confirmed only after the student has been formally invited to respond and has responded or the deadline has passed.");
    }
    const decision = await tx.conductDecision.create({ data: { caseId: id, finding: input.finding, rationale: input.rationale, revisionReason: revising ? input.revisionReason : null, decidedById: actor.userId } });
    await transition(tx, actor, row, input.finding, { action: "DECISION_RECORDED", details: { decisionId: decision.id, finding: input.finding, revision: revising } }, { action: "CONDUCT_DECISION_RECORDED", summary: `Conduct decision recorded: ${input.finding}`, changes: { decisionId: decision.id, finding: input.finding, revision: revising } });
  });
  return getCase(actor, id, false);
}

/** A formal action against a confirmed finding. It is only a record: nothing is applied to marks, attendance, access or status. */
export async function recordAction(actor: Actor, id: string, input: ActionInput): Promise<CaseDetail> {
  const { row, access } = await load(actor, id);
  must(access.permissions.decide, row.status);
  if (row.status !== "CONFIRMED") throw AppError.conflict("A formal action can be recorded only for a confirmed finding.");
  await prisma.$transaction(async (tx) => {
    const latest = await tx.conductDecision.findFirst({ where: { caseId: id }, orderBy: [{ decidedAt: "desc" }, { id: "desc" }] });
    if (!latest || latest.finding !== "CONFIRMED") throw AppError.conflict("A formal action can be recorded only for a confirmed finding.");
    if (latest.communicatedAt) throw AppError.conflict("The decision has already been communicated to the student. Record formal actions before communicating it.");
    const action = await tx.conductAction.create({ data: { caseId: id, decisionId: latest.id, kind: input.kind, description: input.description, effectiveDate: input.effectiveDate, recordedById: actor.userId } });
    await tx.conductEvent.create({ data: { caseId: id, action: "ACTION_RECORDED", details: { actionId: action.id, kind: input.kind }, actorId: actor.userId } });
    await recordAudit(tx, { actor: auditActor(actor), action: "CONDUCT_ACTION_RECORDED", targetType: "CONDUCT", targetId: id, targetLabel: row.caseNumber, summary: "Formal conduct action recorded", changes: { studentId: row.studentId, actionId: action.id, kind: input.kind } });
  });
  return getCase(actor, id, false);
}

/** Formally tells the student the outcome. Until this happens the student sees no finding and no action. */
export async function communicateDecision(actor: Actor, id: string, input: CommunicateInput): Promise<CaseDetail> {
  const { row, access } = await load(actor, id);
  must(access.permissions.decide, row.status);
  if (!isDecidedStatus(row.status)) throw wrongState("Communicating a decision", row.status);
  await prisma.$transaction(async (tx) => {
    const latest = await tx.conductDecision.findFirst({ where: { caseId: id }, orderBy: [{ decidedAt: "desc" }, { id: "desc" }] });
    if (!latest) throw AppError.conflict("There is no decision to communicate.");
    if (latest.communicatedAt) throw AppError.conflict("This decision has already been communicated.");
    // A student who was never told about the matter is not told its outcome here: the institution contacts them outside this system.
    if (!(await tx.conductResponseRequest.count({ where: { caseId: id } }))) throw AppError.conflict("The student was never invited to respond, so there is nothing to communicate through this system.");
    await tx.conductDecision.update({ where: { id: latest.id }, data: { communicatedAt: new Date(), communicatedById: actor.userId, communicationText: input.message } });
    await tx.conductDocument.updateMany({ where: { caseId: id, kind: "DECISION_DOCUMENT", removedAt: null }, data: { sharedWithStudent: true } });
    await tx.conductEvent.create({ data: { caseId: id, action: "DECISION_COMMUNICATED", details: { decisionId: latest.id, finding: latest.finding }, actorId: actor.userId } });
    await recordAudit(tx, { actor: auditActor(actor), action: "CONDUCT_DECISION_COMMUNICATED", targetType: "CONDUCT", targetId: id, targetLabel: row.caseNumber, summary: "Conduct decision communicated to the student", changes: { studentId: row.studentId, decisionId: latest.id, finding: latest.finding } });
  });
  return getCase(actor, id, false);
}

/** Closes a decided case. A confirmed finding must have been communicated first. The finding and full history are kept. */
export async function closeCase(actor: Actor, id: string, input: CloseInput): Promise<CaseDetail> {
  const { row, access } = await load(actor, id);
  must(access.permissions.decide, row.status);
  if (!isDecidedStatus(row.status)) throw wrongState("Closing the case", row.status);
  await prisma.$transaction(async (tx) => {
    if (row.status === "CONFIRMED") {
      const latest = await tx.conductDecision.findFirst({ where: { caseId: id }, orderBy: [{ decidedAt: "desc" }, { id: "desc" }] });
      if (!latest?.communicatedAt) throw AppError.conflict("Communicate the decision to the student before closing a confirmed case.");
    }
    await transition(tx, actor, row, "CLOSED", { action: "CLOSED", details: { remarks: input.remarks ? true : false } }, { action: "CONDUCT_CASE_CLOSED", summary: "Conduct case closed" }, { closedAt: new Date(), closedById: actor.userId, closeRemarks: input.remarks ?? null });
  });
  return getCase(actor, id, false);
}
