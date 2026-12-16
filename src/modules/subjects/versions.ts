import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import {
  assertDeletionConfirmed,
  buildDeletionPreview,
  cascadeAuditChanges,
  inDeletionTransaction,
  lockRow,
  type DeletionConfirmation,
  type DeletionPreview,
  type DeletionTarget,
} from "@/lib/deletion";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { recordAudit } from "@/modules/audit/record";
import type { CreateVersionInput, PlanListQuery, PublishVersionInput, VersionContentInput } from "./schemas";
import { auditActor, authorizePlanWrite, authorizeSubjectRead, canSeeAllVersions } from "./scope";
import { nextVersionNumber, type PlanListRow, type VersionDetail, type VersionRow } from "./shared";
import type { Page } from "@/modules/institution";
import { assertTeachingPlanConsistent, readTree, writeTree } from "./teaching-plans";

const select = {
  id: true,
  subjectId: true,
  version: true,
  title: true,
  status: true,
  effectiveAcademicYear: true,
  changeSummary: true,
  createdAt: true,
  createdById: true,
  updatedAt: true,
  publishedAt: true,
  publishedById: true,
  archivedAt: true,
  basedOn: { select: { version: true } },
  topics: { select: { type: true } },
  _count: { select: { plans: true } },
} satisfies Prisma.LecturePlanVersionSelect;

type Row = Prisma.LecturePlanVersionGetPayload<{ select: typeof select }>;

async function userNames(ids: (string | null)[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((i): i is string => !!i))];
  const users = unique.length ? await prisma.user.findMany({ where: { id: { in: unique } }, select: { id: true, name: true, email: true } }) : [];
  return new Map(users.map((u) => [u.id, u.name || u.email]));
}

function toRow(v: Row, names: Map<string, string>): VersionRow {
  return {
    id: v.id,
    subjectId: v.subjectId,
    version: v.version,
    title: v.title,
    status: v.status,
    effectiveAcademicYear: v.effectiveAcademicYear,
    changeSummary: v.changeSummary,
    basedOnVersion: v.basedOn?.version ?? null,
    topicCount: v.topics.length,
    theory: v.topics.filter((t) => t.type === "THEORY").length,
    practical: v.topics.filter((t) => t.type === "PRACTICAL").length,
    sectionPlans: v._count.plans,
    createdAt: v.createdAt.toISOString(),
    createdBy: names.get(v.createdById) ?? "Unknown user",
    updatedAt: v.updatedAt.toISOString(),
    publishedAt: v.publishedAt?.toISOString() ?? null,
    publishedBy: v.publishedById ? (names.get(v.publishedById) ?? "Unknown user") : null,
    archivedAt: v.archivedAt?.toISOString() ?? null,
  };
}

async function loadSubject(subjectId: string) {
  const s = await prisma.subject.findUnique({ where: { id: subjectId }, select: { id: true, code: true, name: true, departmentId: true, isActive: true } });
  if (!s) throw AppError.notFound("Subject not found");
  return s;
}

/** Versions of a subject, newest first. Readers without plan-write access only see the published version. */
export async function listVersions(actor: Actor, subjectId: string): Promise<VersionRow[]> {
  await authorizeSubjectRead(actor);
  const subject = await loadSubject(subjectId);
  const all = await canSeeAllVersions(actor, subject.departmentId);
  const rows = await prisma.lecturePlanVersion.findMany({ where: { subjectId, ...(all ? {} : { status: "PUBLISHED" }) }, select, orderBy: { version: "desc" } });
  const names = await userNames(rows.flatMap((r) => [r.createdById, r.publishedById]));
  return rows.map((r) => toRow(r, names));
}

export async function getVersion(actor: Actor, versionId: string): Promise<VersionDetail> {
  await authorizeSubjectRead(actor);
  const v = await prisma.lecturePlanVersion.findUnique({ where: { id: versionId }, select: { ...select, subject: { select: { departmentId: true } }, topics: { orderBy: { sequence: "asc" } } } });
  if (!v) throw AppError.notFound("Lecture plan version not found");
  if (v.status !== "PUBLISHED" && !(await canSeeAllVersions(actor, v.subject.departmentId))) throw AppError.notFound("Lecture plan version not found");
  const names = await userNames([v.createdById, v.publishedById]);
  return {
    ...toRow(v, names),
    topics: v.topics.map((t) => ({ id: t.id, sequence: t.sequence, type: t.type, topic: t.topic, durationMinutes: t.durationMinutes })),
  };
}

/** Cross-subject list for Lecture Plans (All / Draft / Published / Archived). */
export async function listPlanVersions(actor: Actor, q: PlanListQuery): Promise<Page<PlanListRow>> {
  await authorizeSubjectRead(actor);
  const wide = await canSeeAllVersions(actor, "");
  const status = wide ? q.status : "PUBLISHED";
  const where: Prisma.LecturePlanVersionWhereInput = {
    ...(status ? { status } : {}),
    subject: {
      ...(q.departmentId ? { departmentId: q.departmentId } : {}),
      ...(q.q ? { OR: [{ code: { contains: q.q, mode: "insensitive" } }, { name: { contains: q.q, mode: "insensitive" } }] } : {}),
    },
  };
  const [total, rows] = await Promise.all([
    prisma.lecturePlanVersion.count({ where }),
    prisma.lecturePlanVersion.findMany({
      where,
      select: { ...select, subject: { select: { code: true, name: true, department: { select: { name: true } } } } },
      orderBy: [{ subject: { code: "asc" } }, { version: "desc" }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
  ]);
  const names = await userNames(rows.flatMap((r) => [r.createdById, r.publishedById]));
  return {
    items: rows.map((r) => ({ ...toRow(r, names), subjectCode: r.subject.code, subjectName: r.subject.name, departmentName: r.subject.department.name })),
    total,
    page: q.page,
    pageSize: q.pageSize,
    pageCount: Math.max(1, Math.ceil(total / q.pageSize)),
  };
}

const topicRows = (versionId: string, topics: VersionContentInput["topics"]) =>
  topics.map((t, i) => ({ versionId, sequence: i + 1, type: t.type, topic: t.topic, durationMinutes: t.durationMinutes ?? null }));

/**
 * Starts a new draft: blank, or a revision that copies a base version's topics. This is the only way
 * to change a published plan: the published version itself is never edited.
 */
export async function createVersion(actor: Actor, subjectId: string, input: CreateVersionInput): Promise<VersionDetail> {
  const subject = await loadSubject(subjectId);
  await authorizePlanWrite(actor, "CREATE", subject.departmentId);
  if (!subject.isActive) throw AppError.conflict("Restore the subject before creating plan versions");
  try {
    const id = await prisma.$transaction(async (tx) => {
      const open = await tx.lecturePlanVersion.findFirst({ where: { subjectId, status: "DRAFT" }, select: { version: true } });
      if (open) throw AppError.conflict(`Version ${open.version} is still a draft. Publish or discard it before starting another.`);
      const base = input.basedOnVersionId
        ? await tx.lecturePlanVersion.findFirst({ where: { id: input.basedOnVersionId, subjectId }, include: { topics: { orderBy: { sequence: "asc" } } } })
        : await tx.lecturePlanVersion.findFirst({ where: { subjectId, status: "PUBLISHED" }, include: { topics: { orderBy: { sequence: "asc" } } } });
      if (input.basedOnVersionId && !base) throw AppError.validation("The base version does not belong to this subject");
      const versions = await tx.lecturePlanVersion.findMany({ where: { subjectId }, select: { version: true } });
      const version = nextVersionNumber(versions.map((v) => v.version));
      const topics = input.topics ?? base?.topics.map((t) => ({ type: t.type, topic: t.topic, durationMinutes: t.durationMinutes ?? undefined })) ?? [];
      const created = await tx.lecturePlanVersion.create({
        data: {
          subjectId,
          version,
          title: input.title ?? base?.title ?? `${subject.name} lecture plan`,
          effectiveAcademicYear: input.effectiveAcademicYear ?? null,
          changeSummary: input.changeSummary ?? null,
          basedOnVersionId: base?.id ?? null,
          createdById: actor.userId,
          updatedById: actor.userId,
        },
      });
      const baseHierarchy = !input.topics && base ? await readTree(tx, base.id) : null;
      if (baseHierarchy?.hierarchical) await writeTree(tx, created.id, baseHierarchy.tree);
      else await tx.lecturePlanVersionTopic.createMany({ data: topicRows(created.id, topics) });
      await recordAudit(tx, {
        actor: auditActor(actor),
        action: "LECTURE_PLAN_VERSION_CREATED",
        targetType: "SUBJECT",
        targetId: subjectId,
        targetLabel: subject.code,
        summary: `Created draft version ${version} of the ${subject.code} lecture plan${base ? ` from version ${base.version}` : ""}`,
        changes: { versionId: created.id, version, basedOn: base?.version ?? null, topics: topics.length },
      });
      return created.id;
    });
    return getVersion(actor, id);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw AppError.conflict("Another draft was created at the same time. Reload and try again.");
    throw err;
  }
}

async function loadForWrite(versionId: string) {
  const v = await prisma.lecturePlanVersion.findUnique({ where: { id: versionId }, select: { id: true, version: true, status: true, subjectId: true, subject: { select: { code: true, departmentId: true } } } });
  if (!v) throw AppError.notFound("Lecture plan version not found");
  return v;
}

/** Only drafts are editable. Anything published or archived must be revised into a new version. */
export async function updateVersion(actor: Actor, versionId: string, input: VersionContentInput): Promise<VersionDetail> {
  const v = await loadForWrite(versionId);
  await authorizePlanWrite(actor, "EDIT", v.subject.departmentId);
  await prisma.$transaction(async (tx) => {
    // Re-check inside the transaction: a concurrent publish must win over this edit.
    const claimed = await tx.lecturePlanVersion.updateMany({
      where: { id: versionId, status: "DRAFT" },
      data: { title: input.title, effectiveAcademicYear: input.effectiveAcademicYear ?? null, changeSummary: input.changeSummary ?? null, updatedById: actor.userId },
    });
    if (claimed.count === 0) throw AppError.conflict(`Version ${v.version} is ${v.status.toLowerCase()} and cannot be edited. Create a new version to make changes.`);
    if ((await tx.teachingPlanTopic.count({ where: { versionId } })) > 0) throw AppError.conflict("This version has a structured teaching plan. Edit it in the teaching plan editor.");
    await tx.lecturePlanVersionTopic.deleteMany({ where: { versionId } });
    await tx.lecturePlanVersionTopic.createMany({ data: topicRows(versionId, input.topics) });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "LECTURE_PLAN_VERSION_UPDATED",
      targetType: "SUBJECT",
      targetId: v.subjectId,
      targetLabel: v.subject.code,
      summary: `Updated draft version ${v.version} of the ${v.subject.code} lecture plan`,
      changes: { versionId, topics: input.topics.length },
    });
  });
  return getVersion(actor, versionId);
}

/** Publishes a draft and archives the previously published version in the same transaction. */
export async function publishVersion(actor: Actor, versionId: string, input: PublishVersionInput): Promise<VersionDetail> {
  const v = await loadForWrite(versionId);
  await authorizePlanWrite(actor, "APPROVE", v.subject.departmentId);
  await prisma.$transaction(async (tx) => {
    const draft = await tx.lecturePlanVersion.findFirst({ where: { id: versionId, status: "DRAFT" }, select: { id: true } });
    if (!draft) throw AppError.conflict(`Version ${v.version} is not a draft`);
    const topics = await tx.lecturePlanVersionTopic.count({ where: { versionId } });
    if (topics === 0) throw AppError.validation("Add at least one topic before publishing");
    await assertTeachingPlanConsistent(tx, versionId);
    // Archive the current version first: only one version per subject may be published at a time.
    const previous = await tx.lecturePlanVersion.findFirst({ where: { subjectId: v.subjectId, status: "PUBLISHED", id: { not: versionId } }, select: { id: true, version: true } });
    if (previous) await tx.lecturePlanVersion.update({ where: { id: previous.id }, data: { status: "ARCHIVED", archivedAt: new Date(), archivedById: actor.userId } });
    const claimed = await tx.lecturePlanVersion.updateMany({ where: { id: versionId, status: "DRAFT" }, data: { status: "PUBLISHED", publishedAt: new Date(), publishedById: actor.userId, changeSummary: input.changeSummary, updatedById: actor.userId } });
    if (claimed.count === 0) throw AppError.conflict(`Version ${v.version} is not a draft`);
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "LECTURE_PLAN_VERSION_PUBLISHED",
      targetType: "SUBJECT",
      targetId: v.subjectId,
      targetLabel: v.subject.code,
      summary: `Published version ${v.version} of the ${v.subject.code} lecture plan${previous ? `, archiving version ${previous.version}` : ""}`,
      changes: { versionId, version: v.version, archivedVersion: previous?.version ?? null, changeSummary: input.changeSummary },
    });
  });
  return getVersion(actor, versionId);
}

/** Retires a published version without a replacement, so the subject has no current plan until another is published. */
export async function archiveVersion(actor: Actor, versionId: string): Promise<VersionDetail> {
  const v = await loadForWrite(versionId);
  await authorizePlanWrite(actor, "APPROVE", v.subject.departmentId);
  await prisma.$transaction(async (tx) => {
    const claimed = await tx.lecturePlanVersion.updateMany({ where: { id: versionId, status: "PUBLISHED" }, data: { status: "ARCHIVED", archivedAt: new Date(), archivedById: actor.userId } });
    if (claimed.count === 0) throw AppError.conflict("Only a published version can be archived");
    await recordAudit(tx, { actor: auditActor(actor), action: "LECTURE_PLAN_VERSION_ARCHIVED", targetType: "SUBJECT", targetId: v.subjectId, targetLabel: v.subject.code, summary: `Archived version ${v.version} of the ${v.subject.code} lecture plan`, changes: { versionId } });
  });
  return getVersion(actor, versionId);
}

async function draftDeletionTarget(db: Prisma.TransactionClient | typeof prisma, versionId: string): Promise<DeletionTarget> {
  const v = await db.lecturePlanVersion.findUnique({
    where: { id: versionId },
    select: { version: true, status: true, subject: { select: { code: true } }, topics: { select: { id: true } }, teachingModules: { select: { id: true, submodules: { select: { id: true } } } }, teachingTopics: { select: { id: true, subtopics: { select: { id: true } } } }, _count: { select: { plans: true } } },
  });
  if (!v) throw AppError.notFound("Lecture plan version not found");
  return {
    type: "lecture_plan_version",
    id: versionId,
    name: `${v.subject.code} version ${v.version}`,
    cascade: [
      { resourceType: "lecture_plan_topic", label: "Lecture plan topics", ids: v.topics.map((t) => t.id) },
      { resourceType: "teaching_plan_module", label: "Teaching plan modules", ids: v.teachingModules.map((m) => m.id) },
      { resourceType: "teaching_plan_submodule", label: "Legacy teaching plan submodules", ids: v.teachingModules.flatMap((m) => m.submodules.map((s) => s.id)) },
      { resourceType: "teaching_plan_topic", label: "Teaching plan topics", ids: v.teachingTopics.map((t) => t.id) },
      { resourceType: "teaching_plan_subtopic", label: "Teaching plan subtopics", ids: v.teachingTopics.flatMap((t) => t.subtopics.map((s) => s.id)) },
    ],
    blockers: [
      { label: "Section lecture plans using this draft", count: v._count.plans },
      { label: "Published or archived versions (kept as history)", count: v.status === "DRAFT" ? 0 : 1 },
    ],
  };
}

export async function previewDraftDeletion(actor: Actor, versionId: string): Promise<DeletionPreview> {
  const v = await loadForWrite(versionId);
  await authorizePlanWrite(actor, "DELETE", v.subject.departmentId);
  return buildDeletionPreview(await draftDeletionTarget(prisma, versionId));
}

/** Deletes an unpublished draft and its topics (confirmed via `previewDraftDeletion`). Published and archived versions are history and are never deleted. */
export async function discardDraft(actor: Actor, versionId: string, confirmation?: DeletionConfirmation): Promise<void> {
  const v = await loadForWrite(versionId);
  await authorizePlanWrite(actor, "DELETE", v.subject.departmentId);
  await inDeletionTransaction(async (tx) => {
    await lockRow(tx, "lecture_plan_version", versionId);
    const draft = await tx.lecturePlanVersion.findFirst({ where: { id: versionId, status: "DRAFT" }, select: { _count: { select: { plans: true } } } });
    if (!draft) throw AppError.conflict("Only a draft can be discarded; published and archived versions are kept as history");
    if (draft._count.plans > 0) throw AppError.conflict("Section plans already use this draft");
    const target = await draftDeletionTarget(tx, versionId);
    assertDeletionConfirmed(target, confirmation);
    await tx.lecturePlanVersion.delete({ where: { id: versionId } });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "LECTURE_PLAN_VERSION_DISCARDED",
      targetType: "SUBJECT",
      targetId: v.subjectId,
      targetLabel: v.subject.code,
      summary: `Discarded draft version ${v.version} of the ${v.subject.code} lecture plan`,
      changes: { versionId, ...cascadeAuditChanges(target) },
    });
  });
}

/** The topics a section plan starts from: the published version only. */
export async function getPublishedTopics(db: Prisma.TransactionClient | typeof prisma, versionId: string, subjectId: string) {
  const v = await db.lecturePlanVersion.findFirst({ where: { id: versionId, subjectId, status: "PUBLISHED" }, include: { topics: { orderBy: { sequence: "asc" } } } });
  if (!v) throw AppError.validation("Only a published lecture plan version of this subject can be used");
  return v.topics;
}
