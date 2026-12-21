import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import {
  assertDeletionConfirmed,
  buildDeletionPreview,
  cascadeAuditChanges,
  compositeId,
  inDeletionTransaction,
  lockRow,
  type DeletionBlocker,
  type DeletionConfirmation,
  type DeletionPreview,
  type DeletionTarget,
} from "@/lib/deletion";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { assertDepartmentUsable, assertSemesterConfigured, type Page } from "@/modules/institution";
import { listAuditForTarget } from "@/modules/audit";
import { recordAudit } from "@/modules/audit/record";
const LIVE_STATUSES = ["SCHEDULED", "COMPLETED"] as const;
import type { CreateSubjectInput, SubjectListQuery, UpdateSubjectDetailsInput } from "./schemas";
import { auditActor, authorizeCatalogueWrite, authorizeSubjectRead, canSeeAllVersions } from "./scope";
import { normalizeCode, offeringScopeKey, type SubjectDetail, type SubjectRow, type SubjectUsage } from "./shared";

type Db = Prisma.TransactionClient;

const rowSelect = {
  id: true,
  code: true,
  name: true,
  description: true,
  category: true,
  credits: true,
  semester: true,
  departmentId: true,
  isActive: true,
  updatedAt: true,
  department: { select: { name: true } },
  _count: { select: { offerings: { where: { status: "ACTIVE" } } } },
  planVersions: { where: { status: "PUBLISHED" }, select: { version: true } },
} satisfies Prisma.SubjectSelect;

function toRow(s: Prisma.SubjectGetPayload<{ select: typeof rowSelect }>): SubjectRow {
  return {
    id: s.id,
    code: s.code,
    name: s.name,
    description: s.description,
    category: s.category,
    credits: Number(s.credits),
    typicalSemester: s.semester,
    departmentId: s.departmentId,
    departmentName: s.department.name,
    isActive: s.isActive,
    activeOfferings: s._count.offerings,
    publishedVersion: s.planVersions[0]?.version ?? null,
    updatedAt: s.updatedAt.toISOString(),
  };
}

const conflict = (err: unknown, message: string): never => {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw AppError.conflict(message);
  throw err;
};

/** New subject codes are unique across the institution, whatever department owns them. */
export async function assertUniversalCode(db: Db, code: string, excludeId?: string): Promise<void> {
  const clash = await db.subject.findFirst({
    where: { code: { equals: code, mode: "insensitive" }, ...(excludeId ? { id: { not: excludeId } } : {}) },
    select: { name: true, department: { select: { name: true } } },
  });
  if (clash) throw AppError.conflict(`Subject code ${code} is already used by "${clash.name}" (${clash.department.name}). Reuse that subject and add an offering instead.`);
}

/** Prerequisites must exist and must not lead back to the subject (no cycles). */
async function assertPrerequisites(db: Db, subjectId: string | null, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  if (subjectId && ids.includes(subjectId)) throw AppError.validation("A subject cannot be its own prerequisite");
  const found = await db.subject.count({ where: { id: { in: ids } } });
  if (found !== new Set(ids).size) throw AppError.validation("A selected prerequisite no longer exists");
  if (!subjectId) return;
  const seen = new Set<string>();
  let frontier = ids;
  while (frontier.length) {
    if (frontier.includes(subjectId)) throw AppError.validation("These prerequisites would create a circular dependency");
    frontier.forEach((f) => seen.add(f));
    const next = await db.subjectPrerequisite.findMany({ where: { subjectId: { in: frontier } }, select: { prerequisiteId: true } });
    frontier = next.map((n) => n.prerequisiteId).filter((n) => !seen.has(n));
  }
}

export async function listCatalogue(actor: Actor, q: SubjectListQuery): Promise<Page<SubjectRow>> {
  await authorizeSubjectRead(actor);
  const where: Prisma.SubjectWhereInput = {
    ...(q.plan === "none" ? { isActive: true, planVersions: { none: { status: "PUBLISHED" as const } } } : q.status === "all" ? {} : { isActive: q.status === "active" }),
    ...(q.departmentId ? { departmentId: q.departmentId } : {}),
    ...(q.category ? { category: q.category } : {}),
    ...(q.q ? { OR: [{ code: { contains: q.q, mode: "insensitive" } }, { name: { contains: q.q, mode: "insensitive" } }] } : {}),
  };
  const orderBy: Prisma.SubjectOrderByWithRelationInput = { [{ code: "code", name: "name", credits: "credits", updated: "updatedAt" }[q.sort]]: q.order };
  const [total, rows] = await Promise.all([
    prisma.subject.count({ where }),
    prisma.subject.findMany({ where, select: rowSelect, orderBy: [orderBy, { id: "asc" }], skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
  ]);
  return { items: rows.map(toRow), total, page: q.page, pageSize: q.pageSize, pageCount: Math.max(1, Math.ceil(total / q.pageSize)) };
}

/** Small, ordered list for pickers (active subjects only). */
export async function listSubjectOptions(actor: Actor): Promise<{ id: string; code: string; name: string; departmentId: string }[]> {
  await authorizeSubjectRead(actor);
  return prisma.subject.findMany({ where: { isActive: true }, select: { id: true, code: true, name: true, departmentId: true }, orderBy: { code: "asc" }, take: 2000 });
}

export async function getSubjectUsage(db: Db | typeof prisma, subjectId: string): Promise<SubjectUsage> {
  const [offerings, activeOfferings, allocations, results, attendanceSessions, facultyAssignments, attendanceThresholds, sectionPlans, scheduledLectures, lectures, planVersions, requiredBy] =
    await Promise.all([
      db.subjectOffering.count({ where: { subjectId } }),
      db.subjectOffering.count({ where: { subjectId, status: "ACTIVE" } }),
      db.subjectAllocation.count({ where: { subjectId } }),
      db.subjectResult.count({ where: { subjectId } }),
      db.attendanceSession.count({ where: { subjectId } }),
      db.facultySubjectAssignment.count({ where: { subjectId } }),
      db.attendanceThreshold.count({ where: { subjectId } }),
      db.subjectLecturePlan.count({ where: { subjectId } }),
      db.lectureSession.count({ where: { subjectId, status: { in: [...LIVE_STATUSES] }, kind: "BASELINE" } }),
      db.lectureSession.count({ where: { subjectId } }),
      db.lecturePlanVersion.count({ where: { subjectId } }),
      db.subjectPrerequisite.count({ where: { prerequisiteId: subjectId } }),
    ]);
  return { offerings, activeOfferings, allocations, results, attendanceSessions, facultyAssignments, attendanceThresholds, sectionPlans, scheduledLectures, lectures, planVersions, requiredBy };
}

export function archiveBlocker(u: SubjectUsage): string | null {
  return u.scheduledLectures > 0 ? `${u.scheduledLectures} scheduled or completed lecture(s) still use this subject. Cancel or complete them first.` : null;
}

export function deleteBlocker(u: SubjectUsage, nonDraftVersions: number): string | null {
  const used = [
    [u.allocations, "student allocation(s)"],
    [u.results, "result(s)"],
    [u.attendanceSessions, "attendance session(s)"],
    [u.facultyAssignments, "faculty assignment(s)"],
    [u.attendanceThresholds, "attendance threshold(s)"],
    [u.sectionPlans, "section lecture plan(s)"],
    [u.lectures, "lecture(s)"],
    [u.requiredBy, "subject(s) that require it"],
    [nonDraftVersions, "published or archived lecture plan version(s)"],
  ].filter(([n]) => (n as number) > 0);
  return used.length ? `Used by ${used.map(([n, l]) => `${n} ${l}`).join(", ")}. Archive it instead to keep the history.` : null;
}

export async function getSubjectDetail(actor: Actor, id: string): Promise<SubjectDetail> {
  await authorizeSubjectRead(actor);
  const s = await prisma.subject.findUnique({
    where: { id },
    select: {
      ...rowSelect,
      createdAt: true,
      prerequisites: { select: { prerequisite: { select: { id: true, code: true, name: true } } }, orderBy: { prerequisite: { code: "asc" } } },
      requiredBy: { select: { subject: { select: { id: true, code: true, name: true } } }, orderBy: { subject: { code: "asc" } } },
    },
  });
  if (!s) throw AppError.notFound("Subject not found");
  const [usage, nonDraft] = await Promise.all([getSubjectUsage(prisma, id), prisma.lecturePlanVersion.count({ where: { subjectId: id, status: { not: "DRAFT" } } })]);
  return {
    ...toRow(s),
    prerequisites: s.prerequisites.map((p) => p.prerequisite),
    requiredBy: s.requiredBy.map((r) => r.subject),
    createdAt: s.createdAt.toISOString(),
    usage,
    archiveBlocker: archiveBlocker(usage),
    deleteBlocker: deleteBlocker(usage, nonDraft),
  };
}

/** Creates the default offering (home department, typical semester) for a subject, if not present. */
export async function ensureDefaultOffering(db: Db, subject: { id: string; departmentId: string; semester: number }, actorId: string | null): Promise<void> {
  const scopeKey = offeringScopeKey({ departmentId: subject.departmentId, semester: subject.semester });
  await db.subjectOffering.upsert({
    where: { subjectId_scopeKey: { subjectId: subject.id, scopeKey } },
    update: {},
    create: { subjectId: subject.id, departmentId: subject.departmentId, semester: subject.semester, scopeKey, createdById: actorId, updatedById: actorId },
  });
}

export async function createSubject(actor: Actor, input: CreateSubjectInput): Promise<SubjectDetail> {
  await authorizeCatalogueWrite(actor, "CREATE", input.departmentId);
  try {
    const id = await prisma.$transaction(async (tx) => {
      await assertDepartmentUsable(tx, input.departmentId);
      await assertSemesterConfigured(tx, input.departmentId, input.semester);
      await assertUniversalCode(tx, input.code);
      await assertPrerequisites(tx, null, input.prerequisiteIds);
      const subject = await tx.subject.create({
        data: {
          departmentId: input.departmentId,
          code: input.code,
          name: input.name,
          description: input.description ?? null,
          category: input.category,
          credits: input.credits,
          semester: input.semester,
          createdById: actor.userId,
          updatedById: actor.userId,
          prerequisites: { create: input.prerequisiteIds.map((prerequisiteId) => ({ prerequisiteId })) },
        },
      });
      if (input.createOffering) await ensureDefaultOffering(tx, subject, actor.userId);
      await recordAudit(tx, {
        actor: auditActor(actor),
        action: "SUBJECT_CREATED",
        targetType: "SUBJECT",
        targetId: subject.id,
        targetLabel: subject.code,
        summary: `Created subject ${subject.code} ${subject.name} (${input.credits} credits)`,
        changes: { code: subject.code, category: input.category, credits: input.credits, departmentId: input.departmentId, prerequisites: input.prerequisiteIds.length },
      });
      return subject.id;
    });
    return getSubjectDetail(actor, id);
  } catch (err) {
    return conflict(err, "A subject with this code already exists");
  }
}

export async function updateSubjectDetails(actor: Actor, id: string, input: UpdateSubjectDetailsInput): Promise<SubjectDetail> {
  const existing = await prisma.subject.findUnique({ where: { id }, include: { prerequisites: { select: { prerequisiteId: true } } } });
  if (!existing) throw AppError.notFound("Subject not found");
  await authorizeCatalogueWrite(actor, "EDIT", existing.departmentId);
  try {
    await prisma.$transaction(async (tx) => {
      if (input.code !== existing.code) await assertUniversalCode(tx, input.code, id);
      if (input.semester !== existing.semester) await assertSemesterConfigured(tx, existing.departmentId, input.semester);
      const results = await tx.subjectResult.count({ where: { subjectId: id } });
      if (results > 0 && (Number(existing.credits) !== input.credits || existing.semester !== input.semester)) {
        throw AppError.conflict("Credits and typical semester cannot change once results exist for this subject");
      }
      await assertPrerequisites(tx, id, input.prerequisiteIds);
      await tx.subjectPrerequisite.deleteMany({ where: { subjectId: id } });
      await tx.subjectPrerequisite.createMany({ data: input.prerequisiteIds.map((prerequisiteId) => ({ subjectId: id, prerequisiteId })) });
      const subject = await tx.subject.update({
        where: { id },
        data: {
          code: input.code,
          name: input.name,
          description: input.description ?? null,
          category: input.category,
          credits: input.credits,
          semester: input.semester,
          updatedById: actor.userId,
        },
      });
      await recordAudit(tx, {
        actor: auditActor(actor),
        action: "SUBJECT_UPDATED",
        targetType: "SUBJECT",
        targetId: id,
        targetLabel: subject.code,
        summary: `Updated subject ${subject.code}`,
        changes: {
          before: { code: existing.code, name: existing.name, category: existing.category, credits: Number(existing.credits), semester: existing.semester, prerequisites: existing.prerequisites.length },
          after: { code: subject.code, name: subject.name, category: subject.category, credits: input.credits, semester: subject.semester, prerequisites: input.prerequisiteIds.length },
        },
      });
    });
    return getSubjectDetail(actor, id);
  } catch (err) {
    return conflict(err, "A subject with this code already exists");
  }
}

/** Archives the subject and its active offerings. History (results, attendance, plans) stays untouched. */
export async function archiveSubject(actor: Actor, id: string): Promise<SubjectDetail> {
  const existing = await prisma.subject.findUnique({ where: { id }, select: { departmentId: true, code: true, isActive: true } });
  if (!existing) throw AppError.notFound("Subject not found");
  await authorizeCatalogueWrite(actor, "EDIT", existing.departmentId);
  await prisma.$transaction(async (tx) => {
    const usage = await getSubjectUsage(tx, id);
    const blocker = archiveBlocker(usage);
    if (blocker) throw AppError.conflict(blocker);
    if (!existing.isActive) return;
    const now = new Date();
    await tx.subjectOffering.updateMany({ where: { subjectId: id, status: "ACTIVE" }, data: { status: "ARCHIVED", archivedAt: now, updatedById: actor.userId } });
    await tx.subject.update({ where: { id }, data: { isActive: false, updatedById: actor.userId } });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "SUBJECT_ARCHIVED",
      targetType: "SUBJECT",
      targetId: id,
      targetLabel: existing.code,
      summary: `Archived subject ${existing.code} and ${usage.activeOfferings} active offering(s)`,
      changes: { usage },
    });
  });
  return getSubjectDetail(actor, id);
}

/** Restores the subject; offerings stay archived until someone re-activates them deliberately. */
export async function restoreSubject(actor: Actor, id: string): Promise<SubjectDetail> {
  const existing = await prisma.subject.findUnique({ where: { id }, select: { departmentId: true, code: true, isActive: true } });
  if (!existing) throw AppError.notFound("Subject not found");
  await authorizeCatalogueWrite(actor, "EDIT", existing.departmentId);
  if (!existing.isActive) {
    await prisma.$transaction(async (tx) => {
      await assertDepartmentUsable(tx, existing.departmentId);
      await tx.subject.update({ where: { id }, data: { isActive: true, updatedById: actor.userId } });
      await recordAudit(tx, { actor: auditActor(actor), action: "SUBJECT_RESTORED", targetType: "SUBJECT", targetId: id, targetLabel: existing.code, summary: `Restored subject ${existing.code}` });
    });
  }
  return getSubjectDetail(actor, id);
}

/** What deleting the subject removes with it, and what refuses the delete. Only unpublished drafts can go along. */
async function subjectDeletionTarget(db: Db | typeof prisma, id: string): Promise<DeletionTarget & { departmentId: string; code: string; title: string }> {
  const existing = await db.subject.findUnique({ where: { id }, select: { departmentId: true, code: true, name: true } });
  if (!existing) throw AppError.notFound("Subject not found");
  const [usage, nonDraft, versions, topics, offerings, prerequisites, tModules, tSubmodules, tTopics, tSubtopics] = await Promise.all([
    getSubjectUsage(db, id),
    db.lecturePlanVersion.count({ where: { subjectId: id, status: { not: "DRAFT" } } }),
    db.lecturePlanVersion.findMany({ where: { subjectId: id }, select: { id: true } }),
    db.lecturePlanVersionTopic.findMany({ where: { version: { subjectId: id } }, select: { id: true } }),
    db.subjectOffering.findMany({ where: { subjectId: id }, select: { id: true } }),
    db.subjectPrerequisite.findMany({ where: { subjectId: id }, select: { prerequisiteId: true } }),
    db.teachingPlanModule.findMany({ where: { version: { subjectId: id } }, select: { id: true } }),
    db.teachingPlanSubmodule.findMany({ where: { module: { version: { subjectId: id } } }, select: { id: true } }),
    db.teachingPlanTopic.findMany({ where: { version: { subjectId: id } }, select: { id: true } }),
    db.teachingPlanSubtopic.findMany({ where: { version: { subjectId: id } }, select: { id: true } }),
  ]);
  const blockers: DeletionBlocker[] = [
    { label: "Student allocations", count: usage.allocations },
    { label: "Results", count: usage.results },
    { label: "Attendance sessions", count: usage.attendanceSessions },
    { label: "Faculty assignments", count: usage.facultyAssignments },
    { label: "Attendance thresholds", count: usage.attendanceThresholds },
    { label: "Section lecture plans", count: usage.sectionPlans },
    { label: "Lectures", count: usage.lectures },
    { label: "Subjects that require it", count: usage.requiredBy },
    { label: "Published or archived lecture plan versions", count: nonDraft },
  ];
  return {
    type: "subject",
    id,
    name: existing.code,
    departmentId: existing.departmentId,
    code: existing.code,
    title: existing.name,
    blockers,
    cascade: [
      { resourceType: "lecture_plan_version", label: "Draft lecture plan versions", ids: versions.map((v) => v.id) },
      { resourceType: "lecture_plan_topic", label: "Lecture plan topics", ids: topics.map((t) => t.id) },
      { resourceType: "teaching_plan_module", label: "Teaching plan modules", ids: tModules.map((m) => m.id) },
      { resourceType: "teaching_plan_submodule", label: "Legacy teaching plan submodules", ids: tSubmodules.map((m) => m.id) },
      { resourceType: "teaching_plan_topic", label: "Teaching plan topics", ids: tTopics.map((m) => m.id) },
      { resourceType: "teaching_plan_subtopic", label: "Teaching plan subtopics", ids: tSubtopics.map((m) => m.id) },
      { resourceType: "subject_offering", label: "Subject offerings", ids: offerings.map((o) => o.id) },
      { resourceType: "subject_prerequisite", label: "Prerequisite links", ids: prerequisites.map((p) => compositeId(id, p.prerequisiteId)) },
    ],
  };
}

export async function previewSubjectDeletion(actor: Actor, id: string): Promise<DeletionPreview> {
  const existing = await prisma.subject.findUnique({ where: { id }, select: { departmentId: true } });
  if (!existing) throw AppError.notFound("Subject not found");
  await authorizeCatalogueWrite(actor, "DELETE", existing.departmentId);
  return buildDeletionPreview(await subjectDeletionTarget(prisma, id));
}

/**
 * Hard delete, only for subjects nothing refers to (e.g. created by mistake). Unpublished drafts, offerings and
 * prerequisite links go with it, which needs the confirmation from `previewSubjectDeletion`.
 */
export async function deleteSubject(actor: Actor, id: string, confirmation?: DeletionConfirmation): Promise<void> {
  const existing = await prisma.subject.findUnique({ where: { id }, select: { departmentId: true } });
  if (!existing) throw AppError.notFound("Subject not found");
  await authorizeCatalogueWrite(actor, "DELETE", existing.departmentId);
  await inDeletionTransaction(async (tx) => {
    await lockRow(tx, "subject", id);
    const target = await subjectDeletionTarget(tx, id);
    const [usage, nonDraft] = await Promise.all([getSubjectUsage(tx, id), tx.lecturePlanVersion.count({ where: { subjectId: id, status: { not: "DRAFT" } } })]);
    const blocker = deleteBlocker(usage, nonDraft);
    if (blocker) throw AppError.conflict(blocker);
    assertDeletionConfirmed(target, confirmation);
    await tx.lecturePlanVersion.deleteMany({ where: { subjectId: id } });
    await tx.subjectOffering.deleteMany({ where: { subjectId: id } });
    await tx.subject.delete({ where: { id } });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "SUBJECT_DELETED",
      targetType: "SUBJECT",
      targetId: id,
      targetLabel: target.code,
      summary: `Deleted unused subject ${target.code} ${target.title}`,
      changes: target.cascade.some((g) => g.ids.length) ? cascadeAuditChanges(target) : undefined,
    });
  });
}

export interface DuplicateGroup {
  reason: "code" | "name";
  subjects: { id: string; code: string; name: string; departmentName: string; isActive: boolean }[];
}

/**
 * Legacy rows can share a code or a name across departments. They are reported, never merged: the same
 * code or name does not prove the same meaning, so an administrator decides.
 */
export async function findDuplicateCandidates(actor: Actor): Promise<DuplicateGroup[]> {
  await authorizeSubjectRead(actor);
  const rows = await prisma.subject.findMany({ select: { id: true, code: true, name: true, isActive: true, department: { select: { name: true } } }, orderBy: { code: "asc" }, take: 5000 });
  const groups: DuplicateGroup[] = [];
  for (const [reason, keyOf] of [
    ["code", (r: (typeof rows)[number]) => normalizeCode(r.code)],
    ["name", (r: (typeof rows)[number]) => r.name.trim().toLowerCase().replace(/\s+/g, " ")],
  ] as const) {
    const by = new Map<string, typeof rows>();
    for (const r of rows) by.set(keyOf(r), [...(by.get(keyOf(r)) ?? []), r]);
    for (const list of by.values()) {
      if (list.length > 1) groups.push({ reason, subjects: list.map((r) => ({ id: r.id, code: r.code, name: r.name, departmentName: r.department.name, isActive: r.isActive })) });
    }
  }
  return groups;
}

export interface SubjectOverview {
  subjects: { active: number; archived: number };
  activeOfferings: number;
  withoutOffering: number;
  withoutPublishedPlan: number;
  draftPlans: number;
  duplicateGroups: number;
}

export async function getSubjectOverview(actor: Actor): Promise<SubjectOverview> {
  await authorizeSubjectRead(actor);
  const [active, archived, activeOfferings, withoutOffering, withoutPublishedPlan, draftPlans, duplicates] = await Promise.all([
    prisma.subject.count({ where: { isActive: true } }),
    prisma.subject.count({ where: { isActive: false } }),
    prisma.subjectOffering.count({ where: { status: "ACTIVE", subject: { isActive: true } } }),
    prisma.subject.count({ where: { isActive: true, offerings: { none: { status: "ACTIVE" } } } }),
    prisma.subject.count({ where: { isActive: true, planVersions: { none: { status: "PUBLISHED" } } } }),
    prisma.lecturePlanVersion.count({ where: { status: "DRAFT" } }),
    findDuplicateCandidates(actor),
  ]);
  return { subjects: { active, archived }, activeOfferings, withoutOffering, withoutPublishedPlan, draftPlans, duplicateGroups: duplicates.length };
}

/** Audit history of the catalogue or of one subject. Visible to those who may edit subjects (entries name the actor). */
export async function listSubjectHistory(actor: Actor, subjectId?: string, limit = 100) {
  await authorizeSubjectRead(actor);
  if (subjectId) {
    const s = await prisma.subject.findUnique({ where: { id: subjectId }, select: { departmentId: true } });
    if (!s) throw AppError.notFound("Subject not found");
    if (!(await canSeeAllVersions(actor, s.departmentId))) throw AppError.forbidden();
    return listAuditForTarget(subjectId, HISTORY_ACTIONS, limit);
  }
  if (!(await canSeeAllVersions(actor, ""))) throw AppError.forbidden();
  return prisma.auditLog.findMany({
    where: { targetType: "SUBJECT", action: { in: [...HISTORY_ACTIONS] } },
    select: { id: true, action: true, actorId: true, actorLabel: true, targetType: true, targetId: true, targetLabel: true, summary: true, changes: true, createdAt: true },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit,
  });
}

const HISTORY_ACTIONS = [
  "SUBJECT_CREATED",
  "SUBJECT_UPDATED",
  "SUBJECT_ARCHIVED",
  "SUBJECT_RESTORED",
  "SUBJECT_DELETED",
  "SUBJECT_OFFERING_SAVED",
  "SUBJECT_OFFERING_ARCHIVED",
  "SUBJECT_OFFERING_REMOVED",
  "LECTURE_PLAN_VERSION_CREATED",
  "LECTURE_PLAN_VERSION_UPDATED",
  "LECTURE_PLAN_VERSION_PUBLISHED",
  "LECTURE_PLAN_VERSION_ARCHIVED",
  "LECTURE_PLAN_VERSION_DISCARDED",
] as const;
