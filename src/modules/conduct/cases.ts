import { randomInt } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import { can } from "@/lib/permissions";
import type { Actor } from "@/lib/permissions/types";
import { canAccessModule } from "@/modules/access";
import { recordAudit } from "@/modules/audit/record";
import { clampPage, pageOf, personMap, personOf, studentRefSelect, studentResource, studentSearch, studentWhere, toStudentRef, and } from "@/modules/mentoring";
import { listDocuments } from "./documents";
import type { AssignInput, CaseCreateInput, CaseListQuery, CaseUpdateInput } from "./schemas";
import { accessFor, auditActor, authorizeCase, authorizeStaff, listScope, moduleActions, type ModuleActions } from "./scope";
import {
  MODULE,
  type ActionView,
  type CaseDetail,
  type CaseSummary,
  type ConductOptions,
  type DecisionView,
  type HistoryEventView,
  type NoteView,
  type Paged,
  type RequestView,
  type ResponseView,
  type ReviewerOption,
} from "./shared";

const summaryInclude = {
  student: { select: { ...studentRefSelect, user: { select: { name: true, profile: { select: { institutionalId: true, departmentId: true, department: { select: { name: true } } } } } } } },
  category: { select: { id: true, name: true } },
  decisions: { orderBy: [{ decidedAt: "desc" }, { id: "desc" }], take: 1, select: { finding: true } },
} satisfies Prisma.ConductCaseInclude;
type SummaryRow = Prisma.ConductCaseGetPayload<{ include: typeof summaryInclude }>;

const detailInclude = {
  ...summaryInclude,
  decisions: { orderBy: [{ decidedAt: "asc" }, { id: "asc" }] },
  requests: { orderBy: [{ requestedAt: "asc" }, { id: "asc" }], include: { response: true } },
  notes: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
  actions: { orderBy: [{ recordedAt: "asc" }, { id: "asc" }] },
  department: { select: { name: true } },
} satisfies Prisma.ConductCaseInclude;
type DetailRow = Prisma.ConductCaseGetPayload<{ include: typeof detailInclude }>;

const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const newCaseNumber = () => `CND-${new Date().getUTCFullYear()}-${Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("")}`;
const isUnique = (err: unknown) => err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

async function toSummaries(rows: SummaryRow[], actor: Actor, actions: ModuleActions): Promise<CaseSummary[]> {
  const people = await personMap(rows.flatMap((r) => [r.reportedById, r.reviewerId]));
  return rows.flatMap((r) => {
    const access = accessFor(actor, r, { studentId: r.studentId, departmentId: r.student.user.profile?.departmentId ?? undefined }, actions);
    if (!access.level) return [];
    return [
      {
        id: r.id,
        caseNumber: r.caseNumber,
        student: toStudentRef(r.student),
        category: r.category,
        title: r.title,
        incidentDate: r.incidentDate,
        reportedAt: r.reportedAt,
        reportedBy: personOf(people, r.reportedById),
        reviewer: personOf(people, r.reviewerId),
        status: r.status,
        // A reporter without review access sees the workflow state, not the institution's findings.
        finding: access.level === "FULL" ? (r.decisions[0]?.finding ?? null) : null,
        level: access.level,
      },
    ];
  });
}

export function caseFilters(q: Partial<CaseListQuery>): Prisma.ConductCaseWhereInput | undefined {
  const parts: Prisma.ConductCaseWhereInput[] = [];
  if (q.q) parts.push({ OR: [{ caseNumber: { contains: q.q, mode: "insensitive" } }, { title: { contains: q.q, mode: "insensitive" } }, { student: studentSearch(q.q) }] });
  if (q.studentId) parts.push({ studentId: q.studentId });
  if (q.departmentId) parts.push({ student: { user: { profile: { departmentId: q.departmentId } } } });
  if (q.admissionYear) parts.push({ student: { admissionYear: q.admissionYear } });
  if (q.categoryId) parts.push({ categoryId: q.categoryId });
  if (q.status) parts.push({ status: q.status });
  if (q.year) parts.push({ incidentDate: { gte: new Date(Date.UTC(q.year, 0, 1)), lt: new Date(Date.UTC(q.year + 1, 0, 1)) } });
  return parts.length ? { AND: parts } : undefined;
}

/**
 * The confidential case directory. Only staff reach it (never a student account), and only cases their grants, an
 * assignment or their own report reach. Reading the list is not audited per row; opening a case is.
 */
export async function listCases(actor: Actor, query: CaseListQuery): Promise<Paged<CaseSummary>> {
  const actions = await authorizeStaff(actor);
  const where = and<Prisma.ConductCaseWhereInput>(listScope(actor), caseFilters(query));
  const total = await prisma.conductCase.count({ where });
  const page = clampPage(total, query.page, query.pageSize);
  const rows = total
    ? await prisma.conductCase.findMany({ where, include: summaryInclude, orderBy: [{ reportedAt: "desc" }, { id: "asc" }], skip: (page - 1) * query.pageSize, take: query.pageSize })
    : [];
  return pageOf(await toSummaries(rows, actor, actions), total, page, query.pageSize);
}

async function loadRow(id: string): Promise<DetailRow> {
  const row = await prisma.conductCase.findUnique({ where: { id }, include: detailInclude });
  if (!row) throw AppError.notFound("Case not found");
  return row;
}

/** Minimal key used to authorize before anything else of the case is loaded. */
async function loadKey(id: string) {
  const row = await prisma.conductCase.findUnique({ where: { id }, select: { id: true, caseNumber: true, status: true, studentId: true, reportedById: true, reviewerId: true } });
  if (!row) throw AppError.notFound("Case not found");
  return row;
}

/** Case detail. FULL viewers get the review; the reporter gets only their report. Every open is audited. */
export async function getCase(actor: Actor, id: string, audit = true): Promise<CaseDetail> {
  const key = await loadKey(id);
  const access = await authorizeCase(actor, key);
  const row = await loadRow(id);
  const [summary] = await toSummaries([row], actor, access.actions);
  const full = access.level === "FULL";
  const people = await personMap([...row.requests.map((r) => r.requestedById), ...row.notes.map((n) => n.authorId), ...row.decisions.flatMap((d) => [d.decidedById, d.communicatedById]), ...row.actions.map((a) => a.recordedById), row.closedById]);
  const documents = await listDocuments(id, full ? undefined : actor.userId);

  const requests: RequestView[] = full ? row.requests.map((r) => ({ id: r.id, requestedAt: r.requestedAt, requestedBy: personOf(people, r.requestedById), deadline: r.deadline, sharedSummary: r.sharedSummary, status: r.status, closedAt: r.closedAt })) : [];
  const responses: ResponseView[] = full
    ? row.requests.flatMap((r) => (r.response ? [{ id: r.response.id, requestId: r.id, body: r.response.body, isLate: r.response.isLate, submittedAt: r.response.submittedAt, attachments: documents.filter((d) => d.responseId === r.response!.id) }] : []))
    : [];
  const notes: NoteView[] = full ? row.notes.map((n) => ({ id: n.id, kind: n.kind, body: n.body, author: personOf(people, n.authorId), createdAt: n.createdAt })) : [];
  const latest = row.decisions.at(-1)?.id;
  const decisions: DecisionView[] = full
    ? row.decisions.map((d) => ({ id: d.id, finding: d.finding, rationale: d.rationale, revisionReason: d.revisionReason, decidedBy: personOf(people, d.decidedById), decidedAt: d.decidedAt, communicatedAt: d.communicatedAt, communicatedBy: personOf(people, d.communicatedById), communicationText: d.communicationText, current: d.id === latest }))
    : [];
  const actions: ActionView[] = full ? row.actions.map((a) => ({ id: a.id, decisionId: a.decisionId, kind: a.kind, description: a.description, effectiveDate: a.effectiveDate, recordedBy: personOf(people, a.recordedById), recordedAt: a.recordedAt })) : [];

  if (audit) {
    await recordAudit(prisma, {
      actor: auditActor(actor),
      action: "CONDUCT_CASE_VIEWED",
      targetType: "CONDUCT",
      targetId: id,
      targetLabel: row.caseNumber,
      summary: "Confidential conduct case viewed",
      changes: { studentId: row.studentId, level: access.level },
    });
  }

  return {
    ...summary,
    description: row.description,
    department: row.department?.name ?? null,
    closedAt: full ? row.closedAt : null,
    closedBy: full ? personOf(people, row.closedById) : null,
    closeRemarks: full ? row.closeRemarks : null,
    requests,
    responses,
    notes,
    decisions,
    actions,
    documents,
    permissions: access.permissions,
  };
}

/** Reports an incident. It starts as an allegation (REPORTED): nothing here records, implies or triggers a finding. */
export async function reportIncident(actor: Actor, input: CaseCreateInput): Promise<CaseDetail> {
  const studentId = await resolveStudent(input);
  const actions = await authorizeStaff(actor);
  const resource = await studentResource(studentId);
  if (!actions.create || !can(actor, "conduct:report", resource)) throw AppError.forbidden();
  const category = await prisma.conductCategory.findUnique({ where: { id: input.categoryId }, select: { isActive: true } });
  if (!category?.isActive) throw AppError.validation("Select an incident category", [{ path: ["categoryId"], message: "Select an incident category" }]);

  for (let attempt = 0; ; attempt++) {
    try {
      const id = await prisma.$transaction(async (tx) => {
        const created = await tx.conductCase.create({
          data: {
            caseNumber: newCaseNumber(),
            studentId,
            categoryId: input.categoryId,
            title: input.title,
            description: input.description,
            incidentDate: input.incidentDate,
            reportedById: actor.userId,
            departmentId: resource.departmentId ?? null,
          },
        });
        await tx.conductEvent.create({ data: { caseId: created.id, action: "REPORTED", toStatus: "REPORTED", actorId: actor.userId } });
        await recordAudit(tx, {
          actor: auditActor(actor),
          action: "CONDUCT_CASE_REPORTED",
          targetType: "CONDUCT",
          targetId: created.id,
          targetLabel: created.caseNumber,
          summary: "Conduct incident reported (allegation; no finding recorded)",
          changes: { studentId, categoryId: input.categoryId, incidentDate: isoDay(input.incidentDate) },
        });
        return created.id;
      });
      return await getCase(actor, id, false);
    } catch (err) {
      if (isUnique(err) && attempt < 4) continue;
      throw err;
    }
  }
}

async function resolveStudent(input: { studentId?: string; institutionalId?: string }): Promise<string> {
  if (input.institutionalId) {
    const profile = await prisma.userProfile.findUnique({ where: { institutionalId: input.institutionalId }, select: { userId: true, user: { select: { studentProfile: { select: { userId: true } } } } } });
    if (!profile?.user.studentProfile) throw AppError.validation("No student has this institutional ID", [{ path: ["institutionalId"], message: "No student has this institutional ID" }]);
    if (input.studentId && input.studentId !== profile.userId) throw AppError.validation("The student ID and institutional ID refer to different students", [{ path: ["studentId"], message: "Does not match the institutional ID" }]);
    return profile.userId;
  }
  const student = await prisma.studentProfile.findUnique({ where: { userId: input.studentId! }, select: { userId: true } });
  if (!student) throw AppError.validation("The selected student does not exist", [{ path: ["studentId"], message: "The selected student does not exist" }]);
  return student.userId;
}

const EDITABLE = ["categoryId", "title", "description", "incidentDate"] as const;

/**
 * Edits the report. Once a response has been requested the allegation is fixed, because the student answers what they were
 * told; later context goes in a review note. Every change is kept, with its earlier value, in the case history.
 */
export async function updateReport(actor: Actor, id: string, input: CaseUpdateInput): Promise<CaseDetail> {
  const key = await loadKey(id);
  const access = await authorizeCase(actor, key);
  if (!access.permissions.editReport) throw AppError.forbidden();
  const row = await prisma.conductCase.findUniqueOrThrow({ where: { id } });
  if (await prisma.conductResponseRequest.count({ where: { caseId: id } })) throw AppError.conflict("A response has already been requested, so the report can no longer be edited. Add a review note instead.");
  if (input.categoryId && input.categoryId !== row.categoryId) {
    const category = await prisma.conductCategory.findUnique({ where: { id: input.categoryId }, select: { isActive: true } });
    if (!category?.isActive) throw AppError.validation("Select an incident category", [{ path: ["categoryId"], message: "Select an incident category" }]);
  }
  const next = { categoryId: input.categoryId ?? row.categoryId, title: input.title ?? row.title, description: input.description ?? row.description, incidentDate: input.incidentDate ?? row.incidentDate };
  const show = (v: unknown) => (v instanceof Date ? isoDay(v) : v);
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const k of EDITABLE) if (show(row[k]) !== show(next[k])) changes[k] = { from: show(row[k]), to: show(next[k]) };
  if (!Object.keys(changes).length) return getCase(actor, id, false);
  await prisma.$transaction(async (tx) => {
    await tx.conductCase.update({ where: { id }, data: { ...next, updatedById: actor.userId } });
    await tx.conductEvent.create({ data: { caseId: id, action: "EDITED", details: changes as Prisma.InputJsonValue, actorId: actor.userId } });
    await recordAudit(tx, { actor: auditActor(actor), action: "CONDUCT_CASE_UPDATED", targetType: "CONDUCT", targetId: id, targetLabel: row.caseNumber, summary: `Conduct incident report edited (${Object.keys(changes).join(", ")})`, changes: { studentId: row.studentId, fields: Object.keys(changes) } });
  });
  return getCase(actor, id, false);
}

const REVIEWER_ROLES = ["ADMINISTRATOR", "HOD_DEAN", "FACULTY", "MENTOR"] as const;

/** Staff who could be assigned as reviewing authority: the department's own staff, plus administrators. */
export async function listEligibleReviewers(actor: Actor, id: string): Promise<ReviewerOption[]> {
  const key = await loadKey(id);
  const access = await authorizeCase(actor, key);
  if (!access.permissions.assign) throw AppError.forbidden();
  const users = await prisma.user.findMany({
    where: {
      id: { not: key.studentId },
      profile: { is: { status: "ACTIVE" } },
      roles: { some: { role: { in: [...REVIEWER_ROLES] } } },
      OR: [{ roles: { some: { role: "ADMINISTRATOR" } } }, ...(access.resource.departmentId ? [{ profile: { is: { departmentId: access.resource.departmentId } } }] : [])],
    },
    select: { id: true, name: true, roles: { select: { role: true } } },
    orderBy: { name: "asc" },
    take: 200,
  });
  const out: ReviewerOption[] = [];
  for (const u of users) {
    const roles = u.roles.map((r) => r.role);
    if (await canAccessModule({ userId: u.id, roles }, MODULE, "VIEW")) out.push({ id: u.id, name: u.name, roles });
  }
  return out;
}

/** Assigns (or clears) the reviewing authority. The assignee gains access to this one case and nothing else. */
export async function assignReviewer(actor: Actor, id: string, input: AssignInput): Promise<CaseDetail> {
  const key = await loadKey(id);
  const access = await authorizeCase(actor, key);
  if (!access.permissions.assign) throw AppError.forbidden();
  if (input.reviewerId) {
    if (!(await listEligibleReviewers(actor, id)).some((r) => r.id === input.reviewerId)) throw AppError.validation("This person cannot be assigned as reviewer for this case", [{ path: ["reviewerId"], message: "Choose an eligible staff member" }]);
  }
  if (key.reviewerId === input.reviewerId) return getCase(actor, id, false);
  await prisma.$transaction(async (tx) => {
    await tx.conductCase.update({ where: { id }, data: { reviewerId: input.reviewerId, reviewerAssignedAt: input.reviewerId ? new Date() : null, reviewerAssignedById: actor.userId, updatedById: actor.userId } });
    await tx.conductEvent.create({ data: { caseId: id, action: "REVIEWER_ASSIGNED", details: { from: key.reviewerId, to: input.reviewerId }, actorId: actor.userId } });
    await recordAudit(tx, { actor: auditActor(actor), action: "CONDUCT_REVIEWER_ASSIGNED", targetType: "CONDUCT", targetId: id, targetLabel: key.caseNumber, summary: input.reviewerId ? "Conduct reviewer assigned" : "Conduct reviewer cleared", changes: { studentId: key.studentId, reviewerId: input.reviewerId } });
  });
  return getCase(actor, id, false);
}

/** The complete case history (events, in order). FULL viewers only; reading it is audited. */
export async function getCaseHistory(actor: Actor, id: string): Promise<HistoryEventView[]> {
  const key = await loadKey(id);
  const access = await authorizeCase(actor, key);
  if (access.level !== "FULL") throw AppError.forbidden();
  const events = await prisma.conductEvent.findMany({ where: { caseId: id }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
  const people = await personMap(events.map((e) => e.actorId));
  await recordAudit(prisma, { actor: auditActor(actor), action: "CONDUCT_HISTORY_VIEWED", targetType: "CONDUCT", targetId: id, targetLabel: key.caseNumber, summary: "Conduct case history viewed", changes: { studentId: key.studentId } });
  return events.map((e) => ({ id: e.id, action: e.action, fromStatus: e.fromStatus, toStatus: e.toStatus, details: e.details as Record<string, unknown> | null, actor: personOf(people, e.actorId), createdAt: e.createdAt }));
}

export async function getConductOptions(actor: Actor): Promise<ConductOptions> {
  await authorizeStaff(actor);
  const scope = studentWhere(actor, "conduct:read");
  const [categories, deptRows, batches, years] = await Promise.all([
    prisma.conductCategory.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    prisma.userProfile.findMany({ where: { user: { studentProfile: { is: scope ?? {} } } }, distinct: ["departmentId"], select: { department: { select: { id: true, name: true } } } }),
    prisma.studentProfile.findMany({ where: scope ?? {}, distinct: ["admissionYear"], select: { admissionYear: true }, take: 100 }),
    prisma.conductCase.findMany({ where: listScope(actor), distinct: ["incidentDate"], select: { incidentDate: true }, take: 5000 }),
  ]);
  return {
    categories,
    departments: deptRows.flatMap((r) => (r.department ? [r.department] : [])).sort((a, b) => a.name.localeCompare(b.name)),
    batches: batches.map((b) => b.admissionYear).sort((a, b) => b - a),
    years: [...new Set(years.map((y) => y.incidentDate.getUTCFullYear()))].sort((a, b) => b - a),
  };
}

export { moduleActions };
