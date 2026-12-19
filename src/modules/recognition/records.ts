import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import { can } from "@/lib/permissions";
import type { Actor, Resource } from "@/lib/permissions/types";
import { recordAudit } from "@/modules/audit/record";
import { clampPage, pageOf, personMap, personOf, studentRefSelect, studentSearch, toStudentRef } from "@/modules/mentoring";
import { activeDocumentCounts, listDocuments, removeStoredObjects } from "./documents";
import type { RecognitionCreateInput, RecognitionListQuery, RecognitionStatusInput, RecognitionUpdateInput } from "./schemas";
import { and, auditActor, authorizeForStudent, authorizeList, canWriteFor, moduleActions, readScope, studentWhere, type ModuleActions } from "./scope";
import type { Paged, RecognitionOptions, RecognitionView, StudentRecognitionView } from "./shared";

export const include = {
  student: { select: { ...studentRefSelect, user: { select: { name: true, profile: { select: { institutionalId: true, departmentId: true, department: { select: { name: true } } } } } } } },
  category: { select: { id: true, name: true } },
  badge: { select: { id: true, name: true } },
  issuingDepartment: { select: { id: true, name: true } },
} satisfies Prisma.StudentRecognitionInclude;
export type RecognitionRow = Prisma.StudentRecognitionGetPayload<{ include: typeof include }>;

interface ViewContext {
  scoped: Actor;
  actions: ModuleActions;
}

const EDITABLE = ["categoryId", "badgeId", "title", "remarks", "recognitionDate", "issuingDepartmentId", "issuingAuthority"] as const;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

export async function toRecognitionViews(rows: RecognitionRow[], ctx: ViewContext, opts: { withDocuments?: boolean } = {}): Promise<RecognitionView[]> {
  if (!rows.length) return [];
  const people = await personMap(rows.flatMap((r) => [r.createdById, r.updatedById, r.withdrawnById]));
  const counts = await activeDocumentCounts(rows.map((r) => r.id));
  return Promise.all(
    rows.map(async (r) => {
      const resource: Resource = { studentId: r.studentId, departmentId: r.student.user.profile?.departmentId ?? undefined };
      return {
        id: r.id,
        student: toStudentRef(r.student),
        category: r.category,
        badge: r.badge,
        title: r.title,
        remarks: r.remarks,
        recognitionDate: r.recognitionDate,
        issuingDepartment: r.issuingDepartment,
        issuingAuthority: r.issuingAuthority,
        status: r.status,
        withdrawnAt: r.withdrawnAt,
        withdrawnReason: r.withdrawnReason,
        withdrawnBy: personOf(people, r.withdrawnById),
        createdBy: personOf(people, r.createdById),
        createdAt: r.createdAt,
        updatedBy: personOf(people, r.updatedById),
        updatedAt: r.updatedAt,
        documentCount: counts.get(r.id) ?? 0,
        documents: opts.withDocuments ? (await listDocuments(r.id)).filter((d) => !d.removedAt || canWriteFor(ctx.scoped, resource, ctx.actions)) : [],
        canEdit: canWriteFor(ctx.scoped, resource, ctx.actions),
        canDelete: ctx.actions.delete && can(ctx.scoped, "recognition:write", resource),
      };
    }),
  );
}

async function loadRow(id: string): Promise<RecognitionRow> {
  const row = await prisma.studentRecognition.findUnique({ where: { id }, include });
  if (!row) throw AppError.notFound("Recognition not found");
  return row;
}

export function recognitionFilters(q: Partial<RecognitionListQuery>): Prisma.StudentRecognitionWhereInput | undefined {
  const parts: Prisma.StudentRecognitionWhereInput[] = [];
  if (q.q) parts.push({ OR: [{ student: studentSearch(q.q) }, { title: { contains: q.q, mode: "insensitive" } }, { category: { name: { contains: q.q, mode: "insensitive" } } }, { badge: { name: { contains: q.q, mode: "insensitive" } } }] });
  if (q.studentId) parts.push({ studentId: q.studentId });
  if (q.departmentId) parts.push({ student: { user: { profile: { departmentId: q.departmentId } } } });
  if (q.admissionYear) parts.push({ student: { admissionYear: q.admissionYear } });
  if (q.categoryId) parts.push({ categoryId: q.categoryId });
  if (q.badgeId) parts.push({ badgeId: q.badgeId });
  if (q.year) parts.push({ recognitionDate: { gte: new Date(Date.UTC(q.year, 0, 1)), lt: new Date(Date.UTC(q.year + 1, 0, 1)) } });
  if (q.status) parts.push({ status: q.status });
  return parts.length ? { AND: parts } : undefined;
}

/** Filterable, paginated recognition directory within the viewer's read scope. */
export async function listRecognitions(actor: Actor, query: RecognitionListQuery): Promise<Paged<RecognitionView>> {
  const scoped = await authorizeList(actor);
  const where = and<Prisma.StudentRecognitionWhereInput>(readScope(scoped), recognitionFilters(query));
  const total = await prisma.studentRecognition.count({ where });
  const page = clampPage(total, query.page, query.pageSize);
  const rows = total
    ? await prisma.studentRecognition.findMany({ where, include, orderBy: [{ recognitionDate: "desc" }, { createdAt: "desc" }, { id: "asc" }], skip: (page - 1) * query.pageSize, take: query.pageSize })
    : [];
  return pageOf(await toRecognitionViews(rows, { scoped, actions: await moduleActions(actor) }), total, page, query.pageSize);
}

export async function getRecognition(actor: Actor, id: string): Promise<RecognitionView> {
  const row = await loadRow(id);
  const { scoped, resource } = await authorizeForStudent(actor, "VIEW", "recognition:read", row.studentId);
  // A withdrawn recognition is not shown to people who cannot record recognition (including the student it was about).
  if (row.status === "WITHDRAWN" && !can(scoped, "recognition:write", resource)) throw AppError.notFound("Recognition not found");
  return (await toRecognitionViews([row], { scoped, actions: await moduleActions(actor) }, { withDocuments: true }))[0];
}

/** Everything the profile's Recognition tab shows, newest first. */
export async function getStudentRecognition(actor: Actor, studentId: string): Promise<StudentRecognitionView> {
  const { scoped, resource } = await authorizeForStudent(actor, "VIEW", "recognition:read", studentId);
  const actions = await moduleActions(actor);
  const canRecord = actions.create && can(scoped, "recognition:write", resource);
  const hideWithdrawn = !can(scoped, "recognition:write", resource);
  const rows = await prisma.studentRecognition.findMany({
    where: { studentId, ...(hideWithdrawn ? { status: "ACTIVE" as const } : {}) },
    include,
    orderBy: [{ recognitionDate: "desc" }, { createdAt: "desc" }, { id: "asc" }],
  });
  return { records: await toRecognitionViews(rows, { scoped, actions }, { withDocuments: true }), canRecord };
}

export async function getRecognitionOptions(actor: Actor): Promise<RecognitionOptions> {
  const scoped = await authorizeList(actor);
  const where = readScope(scoped);
  const studentScope = studentWhere(scoped, "recognition:read");
  const [deptRows, batches, years, categories, badges] = await Promise.all([
    prisma.userProfile.findMany({ where: { user: { studentProfile: { is: studentScope ?? {} } } }, distinct: ["departmentId"], select: { department: { select: { id: true, name: true } } } }),
    prisma.studentProfile.findMany({ where: studentScope ?? {}, distinct: ["admissionYear"], select: { admissionYear: true }, take: 100 }),
    prisma.studentRecognition.findMany({ where, select: { recognitionDate: true }, distinct: ["recognitionDate"], take: 5000 }),
    prisma.recognitionCategory.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    prisma.recognitionBadge.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, categoryId: true } }),
  ]);
  return {
    departments: deptRows.flatMap((r) => (r.department ? [r.department] : [])).sort((a, b) => a.name.localeCompare(b.name)),
    batches: batches.map((b) => b.admissionYear).sort((a, b) => b - a),
    years: [...new Set(years.map((y) => y.recognitionDate.getUTCFullYear()))].sort((a, b) => b - a),
    categories,
    badges,
  };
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

/** The category must be active and the badge, when given, must be active and belong to that category. */
async function validateCatalog(categoryId: string, badgeId: string | null, db: Pick<typeof prisma, "recognitionCategory" | "recognitionBadge"> = prisma) {
  const category = await db.recognitionCategory.findUnique({ where: { id: categoryId }, select: { isActive: true } });
  if (!category) throw AppError.validation("The recognition category does not exist", [{ path: ["categoryId"], message: "Select a category" }]);
  if (!category.isActive) throw AppError.validation("This recognition category is no longer available", [{ path: ["categoryId"], message: "This category is no longer available" }]);
  if (badgeId) {
    const badge = await db.recognitionBadge.findUnique({ where: { id: badgeId }, select: { categoryId: true, isActive: true } });
    if (!badge || badge.categoryId !== categoryId) throw AppError.validation("The badge does not belong to the selected category", [{ path: ["badgeId"], message: "Choose a badge from the selected category" }]);
    if (!badge.isActive) throw AppError.validation("This badge is no longer available", [{ path: ["badgeId"], message: "This badge is no longer available" }]);
  }
}

async function validateDepartment(id: string | null) {
  if (id && !(await prisma.department.findUnique({ where: { id }, select: { id: true } }))) throw AppError.validation("The issuing department does not exist", [{ path: ["issuingDepartmentId"], message: "Select a department" }]);
}

/** Creates a recognition. The student must exist and be reachable through the actor's write grant. */
export async function createRecognition(actor: Actor, input: RecognitionCreateInput): Promise<RecognitionView> {
  const studentId = await resolveStudent(input);
  await authorizeForStudent(actor, "CREATE", "recognition:write", studentId);
  await validateCatalog(input.categoryId, input.badgeId);
  await validateDepartment(input.issuingDepartmentId);
  const id = await prisma.$transaction(async (tx) => {
    const created = await tx.studentRecognition.create({
      data: {
        studentId,
        categoryId: input.categoryId,
        badgeId: input.badgeId,
        title: input.title,
        remarks: input.remarks,
        recognitionDate: input.recognitionDate,
        issuingDepartmentId: input.issuingDepartmentId,
        issuingAuthority: input.issuingAuthority,
        createdById: actor.userId,
      },
    });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "RECOGNITION_CREATED",
      targetType: "RECOGNITION",
      targetId: created.id,
      targetLabel: input.title,
      summary: "Recognition recorded",
      changes: { studentId, categoryId: input.categoryId, badgeId: input.badgeId, recognitionDate: isoDay(input.recognitionDate) },
    });
    return created.id;
  });
  return getRecognition(actor, id);
}

/** Edits a recognition. Every changed field is kept, with its earlier value, in the audit log. */
export async function updateRecognition(actor: Actor, id: string, input: RecognitionUpdateInput): Promise<RecognitionView> {
  const row = await loadRow(id);
  const { scoped, resource } = await authorizeForStudent(actor, "EDIT", "recognition:write", row.studentId);
  if (!canWriteFor(scoped, resource, await moduleActions(actor))) throw AppError.forbidden();

  const next = {
    categoryId: input.categoryId ?? row.categoryId,
    badgeId: input.badgeId === undefined ? row.badgeId : input.badgeId,
    title: input.title ?? row.title,
    remarks: input.remarks === undefined ? row.remarks : input.remarks,
    recognitionDate: input.recognitionDate ?? row.recognitionDate,
    issuingDepartmentId: input.issuingDepartmentId === undefined ? row.issuingDepartmentId : input.issuingDepartmentId,
    issuingAuthority: input.issuingAuthority === undefined ? row.issuingAuthority : input.issuingAuthority,
  };
  const show = (k: (typeof EDITABLE)[number], v: unknown) => (v instanceof Date ? isoDay(v) : v);
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const key of EDITABLE) if (show(key, row[key]) !== show(key, next[key])) changes[key] = { from: show(key, row[key]), to: show(key, next[key]) };
  if (!Object.keys(changes).length) return getRecognition(actor, id);

  // The catalogue is re-checked only for what changed, so an old record whose badge was later deactivated stays editable.
  if (changes.categoryId || changes.badgeId) await validateCatalog(next.categoryId, next.badgeId);
  if (changes.issuingDepartmentId) await validateDepartment(next.issuingDepartmentId);
  await prisma.$transaction(async (tx) => {
    await tx.studentRecognition.update({ where: { id }, data: { ...next, updatedById: actor.userId } });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "RECOGNITION_UPDATED",
      targetType: "RECOGNITION",
      targetId: id,
      targetLabel: next.title,
      summary: `Recognition updated (${Object.keys(changes).join(", ")})`,
      changes: { studentId: row.studentId, fields: changes },
    });
  });
  return getRecognition(actor, id);
}

/** Withdraws a recognition awarded in error (with a reason) or restores it. The row, documents and history are kept. */
export async function setRecognitionStatus(actor: Actor, id: string, input: RecognitionStatusInput): Promise<RecognitionView> {
  const row = await loadRow(id);
  const { scoped, resource } = await authorizeForStudent(actor, "EDIT", "recognition:write", row.studentId);
  if (!canWriteFor(scoped, resource, await moduleActions(actor))) throw AppError.forbidden();
  if (row.status === input.status) return getRecognition(actor, id);
  const withdrawing = input.status === "WITHDRAWN";
  await prisma.$transaction(async (tx) => {
    await tx.studentRecognition.update({
      where: { id },
      data: withdrawing
        ? { status: "WITHDRAWN", withdrawnAt: new Date(), withdrawnById: actor.userId, withdrawnReason: input.reason, updatedById: actor.userId }
        : { status: "ACTIVE", withdrawnAt: null, withdrawnById: null, withdrawnReason: null, updatedById: actor.userId },
    });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: withdrawing ? "RECOGNITION_WITHDRAWN" : "RECOGNITION_RESTORED",
      targetType: "RECOGNITION",
      targetId: id,
      targetLabel: row.title,
      summary: withdrawing ? "Recognition withdrawn" : "Recognition restored",
      changes: { studentId: row.studentId, reason: input.reason ?? null },
    });
  });
  return getRecognition(actor, id);
}

/** Removes an entry made in error. The audit log keeps what was deleted; stored files are removed with it. */
export async function deleteRecognition(actor: Actor, id: string): Promise<void> {
  const row = await loadRow(id);
  const { scoped, resource } = await authorizeForStudent(actor, "DELETE", "recognition:write", row.studentId);
  if (!can(scoped, "recognition:write", resource)) throw AppError.forbidden();
  const documents = await prisma.recognitionDocument.findMany({ where: { recognitionId: id }, select: { storageKey: true } });
  await prisma.$transaction(async (tx) => {
    await tx.studentRecognition.delete({ where: { id } });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "RECOGNITION_DELETED",
      targetType: "RECOGNITION",
      targetId: id,
      targetLabel: row.title,
      summary: "Recognition deleted",
      changes: { studentId: row.studentId, categoryId: row.categoryId, status: row.status, documents: documents.length },
    });
  });
  await removeStoredObjects(documents.map((d) => d.storageKey));
}
