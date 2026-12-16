import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import { buildTemplate, readSheet, type TemplateColumn } from "@/lib/import/workbook";
import type { Actor } from "@/lib/permissions/types";
import { recordAudit } from "@/modules/audit/record";
import type { ImportTeachingPlanInput, SaveTeachingPlanInput } from "./schemas";
import { auditActor, authorizePlanWrite } from "./scope";
import { nextVersionNumber } from "./shared";
import {
  TEMPLATE_EXAMPLE_ROWS,
  TEMPLATE_HEADERS,
  deriveDemand,
  lectureGroups,
  lectureLabel,
  parseTeachingRows,
  publishIssues,
  reconcileDemand,
  treeTotals,
  validateTree,
  type ParsedTeachingSheet,
  type TeachingIssue,
  type TeachingLectureType,
  type TeachingPlanTree,
  type TeachingTotals,
} from "./teaching-shared";
import { getVersion } from "./versions";
import type { VersionDetail } from "./shared";

type Db = Prisma.TransactionClient | typeof prisma;

export interface TeachingPlanDetail {
  version: VersionDetail;
  tree: TeachingPlanTree;
  totals: TeachingTotals;
  /** False for versions without a module → topic → subtopic plan: their flat lectures are shown as one subtopic each. */
  hierarchical: boolean;
  /** Problems that block saving. */
  issues: TeachingIssue[];
  /** Problems that only block publishing (numbering gaps, empty topics). */
  publishIssues: TeachingIssue[];
}

const optional = (v: string | null | undefined) => (v ? v : undefined);

/** Reads a version's teaching plan as a tree. Versions without one show each flat lecture as one subtopic. */
export async function readTree(db: Db, versionId: string): Promise<{ tree: TeachingPlanTree; hierarchical: boolean }> {
  const [modules, topics, subtopics] = await Promise.all([
    db.teachingPlanModule.findMany({ where: { versionId }, orderBy: { sequence: "asc" } }),
    db.teachingPlanTopic.findMany({ where: { versionId }, orderBy: { sequence: "asc" } }),
    db.teachingPlanSubtopic.findMany({ where: { versionId }, orderBy: [{ topicId: "asc" }, { sequence: "asc" }] }),
  ]);
  if (topics.length === 0) {
    const flat = await db.lecturePlanVersionTopic.findMany({ where: { versionId }, orderBy: { sequence: "asc" } });
    return {
      hierarchical: false,
      tree: { modules: flat.length ? [{ title: "Lecture plan", topics: flat.map((t) => ({ name: t.topic, type: t.type, subtopics: [{ name: t.topic, type: t.type, plannedLecture: t.sequence }] })) }] : [] },
    };
  }
  return {
    hierarchical: true,
    tree: {
      modules: modules.map((m) => ({
        id: m.id,
        title: m.title,
        description: optional(m.description),
        topics: topics
          .filter((t) => t.moduleId === m.id)
          .map((t) => ({
            id: t.id,
            name: t.name,
            description: optional(t.description),
            type: t.type,
            learningOutcomes: optional(t.learningOutcomes),
            resources: optional(t.resources),
            subtopics: subtopics
              .filter((s) => s.topicId === t.id)
              .map((s) => ({
                id: s.id,
                name: s.name,
                description: optional(s.description),
                type: s.type,
                plannedLecture: s.plannedLecture,
                estimatedMinutes: s.estimatedMinutes ?? undefined,
                reference: optional(s.reference),
                expectedSessions: s.expectedSessions > 1 ? s.expectedSessions : undefined,
              })),
          })),
      })),
    },
  };
}

/**
 * Replaces a version's content with the tree and derives the flat lectures (one row per distinct planned lecture,
 * in lecture order) from it in the same transaction. The flat rows are what section plans and the timetable engine
 * consume, so the two can never disagree.
 */
export async function writeTree(tx: Prisma.TransactionClient, versionId: string, tree: TeachingPlanTree): Promise<void> {
  await tx.lecturePlanVersionTopic.deleteMany({ where: { versionId } });
  await tx.teachingPlanTopic.deleteMany({ where: { versionId } });
  await tx.teachingPlanModule.deleteMany({ where: { versionId } });

  let topicSequence = 0;
  for (const [mi, m] of tree.modules.entries()) {
    const mod = await tx.teachingPlanModule.create({ data: { versionId, sequence: mi + 1, title: m.title, description: m.description ?? null } });
    for (const t of m.topics) {
      const topic = await tx.teachingPlanTopic.create({
        data: { versionId, moduleId: mod.id, sequence: ++topicSequence, name: t.name, description: t.description ?? null, type: t.type, learningOutcomes: t.learningOutcomes ?? null, resources: t.resources ?? null },
      });
      if (t.subtopics.length) {
        await tx.teachingPlanSubtopic.createMany({
          data: t.subtopics.map((s, i) => ({
            versionId,
            topicId: topic.id,
            sequence: i + 1,
            name: s.name,
            description: s.description ?? null,
            type: s.type,
            plannedLecture: s.plannedLecture,
            estimatedMinutes: s.estimatedMinutes ?? null,
            reference: s.reference ?? null,
            expectedSessions: s.expectedSessions ?? 1,
          })),
        });
      }
    }
  }

  const groups = lectureGroups(tree);
  const rows: Prisma.LecturePlanVersionTopicCreateManyInput[] = [];
  for (const [i, g] of groups.entries()) {
    if (!g.type) throw AppError.validation(`Lecture ${g.number} mixes Theory and Practical subtopics`);
    const minutes = g.subtopics.map((f) => f.subtopic.estimatedMinutes);
    rows.push({
      versionId,
      sequence: i + 1,
      type: g.type,
      topic: lectureLabel(g.subtopics.map((f) => ({ topic: f.topic.name, subtopic: f.subtopic.name }))),
      durationMinutes: minutes.every((m): m is number => m !== undefined) ? minutes.reduce((a, b) => a + b, 0) : null,
    });
  }
  if (rows.length) await tx.lecturePlanVersionTopic.createMany({ data: rows });
}

/** Publishing check: the plan must be complete and the derived lectures must equal what the subtopics need, per type. */
export async function assertTeachingPlanConsistent(db: Db, versionId: string): Promise<void> {
  const { tree, hierarchical } = await readTree(db, versionId);
  if (!hierarchical) return;
  const problems = [...validateTree(tree), ...publishIssues(tree)];
  if (problems.length) throw AppError.validation(`The teaching plan is not ready to publish: ${problems.map((p) => p.message).join("; ")}`);
  const flat = await db.lecturePlanVersionTopic.findMany({ where: { versionId }, select: { type: true } });
  const result = reconcileDemand(deriveDemand(tree), { theory: flat.filter((u) => u.type === "THEORY").length, practical: flat.filter((u) => u.type === "PRACTICAL").length });
  if (!result.ok) throw AppError.conflict(`${result.messages.join(". ")}. Save the teaching plan again before publishing.`);
}

export async function getTeachingPlan(actor: Actor, versionId: string): Promise<TeachingPlanDetail> {
  const version = await getVersion(actor, versionId);
  const { tree, hierarchical } = await readTree(prisma, versionId);
  return { version, tree, totals: treeTotals(tree), hierarchical, issues: validateTree(tree), publishIssues: publishIssues(tree) };
}

async function loadDraftForWrite(versionId: string) {
  const v = await prisma.lecturePlanVersion.findUnique({ where: { id: versionId }, select: { id: true, version: true, status: true, subjectId: true, subject: { select: { code: true, departmentId: true } } } });
  if (!v) throw AppError.notFound("Lecture plan version not found");
  return v;
}

/** Saves the hierarchical content of a draft. Published and archived versions are immutable and answer 409. */
export async function saveTeachingPlan(actor: Actor, versionId: string, input: SaveTeachingPlanInput): Promise<TeachingPlanDetail> {
  const v = await loadDraftForWrite(versionId);
  await authorizePlanWrite(actor, "EDIT", v.subject.departmentId);
  const totals = treeTotals(input.tree);
  await prisma.$transaction(async (tx) => {
    // Claim the draft first so a concurrent publish wins over this edit.
    const claimed = await tx.lecturePlanVersion.updateMany({
      where: { id: versionId, status: "DRAFT" },
      data: {
        updatedById: actor.userId,
        ...(input.title ? { title: input.title } : {}),
        ...(input.effectiveAcademicYear !== undefined ? { effectiveAcademicYear: input.effectiveAcademicYear } : {}),
        ...(input.changeSummary !== undefined ? { changeSummary: input.changeSummary } : {}),
      },
    });
    if (claimed.count === 0) throw AppError.conflict(`Version ${v.version} is ${v.status.toLowerCase()} and cannot be edited. Create a new version to make changes.`);
    await writeTree(tx, versionId, input.tree);
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "TEACHING_PLAN_SAVED",
      targetType: "SUBJECT",
      targetId: v.subjectId,
      targetLabel: v.subject.code,
      summary: `Saved the teaching plan of draft version ${v.version} of ${v.subject.code}: ${totals.topics} topic(s), ${totals.subtopics} subtopic(s), ${totals.lectures} planned lecture(s)`,
      changes: { versionId, ...totals },
    });
  });
  return getTeachingPlan(actor, versionId);
}

// Excel import ------------------------------------------------------------------------------------------

const SHEET_COLUMNS: TemplateColumn[] = [
  { key: "module", header: "Module", required: true, width: 28, description: "Group of topics; repeat the same value on every row of the module", accepted: "Text up to 200 characters" },
  { key: "topic", header: "Topic", required: true, width: 34, description: "Topic of the module; repeat the same value on every row of the topic", accepted: "Text up to 200 characters" },
  { key: "subtopic", header: "Subtopic", required: true, width: 38, description: "Smallest unit of syllabus content that faculty mark as taught; one row each", accepted: "Text up to 200 characters; unique within its topic" },
  { key: "lecture", header: "Planned Lecture", required: true, width: 17, description: "Number of the lecture the subtopic is planned for. Several subtopics, also of different topics, can share a lecture", accepted: "Whole number; numbers run 1, 2, 3… without gaps" },
  { key: "type", header: "Lecture Type", required: true, width: 14, description: "Theory or practical lecture; all subtopics of one lecture share the type", accepted: "Theory or Practical", list: { values: ["Theory", "Practical"], strict: true } },
  { key: "description", header: "Description", required: false, width: 40, description: "What the subtopic covers", accepted: "Text up to 1000 characters" },
];

const SHEET_KEYS = ["module", "topic", "subtopic", "lecture", "type", "description"] as const;

export async function buildTeachingTemplate(): Promise<{ body: Buffer; contentType: string; fileName: string }> {
  const body = await buildTemplate({
    columns: SHEET_COLUMNS,
    examples: TEMPLATE_EXAMPLE_ROWS.map((row) => Object.fromEntries(SHEET_KEYS.map((k, i) => [k, row[i]]))),
    notes: [
      "Delete the grey example rows before uploading. Columns can be in any order.",
      "One row per subtopic. Rows with the same Module and Topic are grouped; the order of rows is the teaching order.",
      "Planned Lecture is the number of the lecture a subtopic is planned for. A lecture can hold several subtopics, also from different topics, and a topic can span several lectures.",
      "Lecture numbers run 1, 2, 3… without gaps, and every lecture is either Theory or Practical.",
      "The number of distinct lectures per type becomes the lecture demand used by timetable generation.",
      "Nothing is saved until you review the preview and choose Save as draft.",
    ],
  });
  return { body, contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", fileName: "teaching-plan-template.xlsx" };
}

/** Parses an uploaded workbook without saving anything. Problems are returned, never thrown, so the user can fix them. */
export async function previewTeachingImport(actor: Actor, subjectId: string, buffer: Buffer): Promise<ParsedTeachingSheet> {
  const subject = await prisma.subject.findUnique({ where: { id: subjectId }, select: { departmentId: true } });
  if (!subject) throw AppError.notFound("Subject not found");
  await authorizePlanWrite(actor, "CREATE", subject.departmentId);
  let parsed: Awaited<ReturnType<typeof readSheet>>;
  try {
    parsed = await readSheet(buffer, SHEET_COLUMNS);
  } catch (err) {
    if (err instanceof AppError) {
      const empty: TeachingPlanTree = { modules: [] };
      return { tree: empty, issues: [{ message: err.message }], rowCount: 0, totals: treeTotals(empty) };
    }
    throw err;
  }
  const grid: string[][] = [[...TEMPLATE_HEADERS]];
  for (const r of parsed) grid[r.row - 1] = SHEET_KEYS.map((k) => r.cells[k] ?? "");
  for (let i = 0; i < grid.length; i++) grid[i] ??= [];
  return parseTeachingRows(grid);
}

/** Saves a previewed tree as a new draft, or into the open draft when `versionId` is given. */
export async function importTeachingPlan(actor: Actor, subjectId: string, input: ImportTeachingPlanInput): Promise<TeachingPlanDetail> {
  const subject = await prisma.subject.findUnique({ where: { id: subjectId }, select: { id: true, code: true, name: true, departmentId: true, isActive: true } });
  if (!subject) throw AppError.notFound("Subject not found");
  await authorizePlanWrite(actor, input.versionId ? "EDIT" : "CREATE", subject.departmentId);
  if (!subject.isActive) throw AppError.conflict("Restore the subject before importing a teaching plan");
  const totals = treeTotals(input.tree);
  if (totals.subtopics === 0) throw AppError.validation("The file has no subtopics to import");
  try {
    const id = await prisma.$transaction(async (tx) => {
      let versionId = input.versionId;
      let version: number;
      if (versionId) {
        const claimed = await tx.lecturePlanVersion.findFirst({ where: { id: versionId, subjectId, status: "DRAFT" }, select: { version: true } });
        if (!claimed) throw AppError.conflict("Only a draft of this subject can receive an import");
        await tx.lecturePlanVersion.update({ where: { id: versionId }, data: { updatedById: actor.userId } });
        version = claimed.version;
      } else {
        const open = await tx.lecturePlanVersion.findFirst({ where: { subjectId, status: "DRAFT" }, select: { version: true } });
        if (open) throw AppError.conflict(`Version ${open.version} is still a draft. Import into it, or publish or discard it first.`);
        const versions = await tx.lecturePlanVersion.findMany({ where: { subjectId }, select: { version: true } });
        version = nextVersionNumber(versions.map((v) => v.version));
        const created = await tx.lecturePlanVersion.create({
          data: { subjectId, version, title: input.title ?? `${subject.name} teaching plan`, changeSummary: input.fileName ? `Imported from ${input.fileName}` : "Imported from Excel", createdById: actor.userId, updatedById: actor.userId },
        });
        versionId = created.id;
      }
      await writeTree(tx, versionId, input.tree);
      await recordAudit(tx, {
        actor: auditActor(actor),
        action: "TEACHING_PLAN_IMPORTED",
        targetType: "SUBJECT",
        targetId: subjectId,
        targetLabel: subject.code,
        summary: `Imported a teaching plan into draft version ${version} of ${subject.code}: ${totals.topics} topic(s), ${totals.subtopics} subtopic(s), ${totals.lectures} planned lecture(s)`,
        changes: { versionId, fileName: input.fileName ?? null, ...totals },
      });
      return versionId;
    });
    return getTeachingPlan(actor, id);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw AppError.conflict("Another draft was created at the same time. Reload and try again.");
    throw err;
  }
}

// Section snapshot source --------------------------------------------------------------------------------

export interface PublishedTeachingSubtopic {
  id: string;
  sequence: number;
  name: string;
  description: string | null;
  type: TeachingLectureType;
  plannedLecture: number;
  estimatedMinutes: number | null;
  reference: string | null;
  expectedSessions: number;
}

export interface PublishedTeachingTopic {
  id: string;
  sequence: number;
  name: string;
  description: string | null;
  type: TeachingLectureType;
  learningOutcomes: string | null;
  resources: string | null;
  moduleTitle: string | null;
  moduleSequence: number | null;
  submoduleTitle: string | null;
  submoduleSequence: number | null;
  subtopics: PublishedTeachingSubtopic[];
}

/** Topics of a published version with their subtopics; empty for versions without a teaching plan. */
export async function getPublishedTeachingTopics(db: Db, versionId: string, subjectId: string): Promise<PublishedTeachingTopic[]> {
  const v = await db.lecturePlanVersion.findFirst({ where: { id: versionId, subjectId, status: "PUBLISHED" }, select: { id: true } });
  if (!v) throw AppError.validation("Only a published lecture plan version of this subject can be used");
  const topics = await db.teachingPlanTopic.findMany({
    where: { versionId },
    orderBy: { sequence: "asc" },
    include: { module: { select: { title: true, sequence: true } }, submodule: { select: { title: true, sequence: true } }, subtopics: { orderBy: { sequence: "asc" } } },
  });
  return topics.map((t) => ({
    id: t.id,
    sequence: t.sequence,
    name: t.name,
    description: t.description,
    type: t.type,
    learningOutcomes: t.learningOutcomes,
    resources: t.resources,
    moduleTitle: t.module?.title ?? null,
    moduleSequence: t.module?.sequence ?? null,
    submoduleTitle: t.submodule?.title ?? null,
    submoduleSequence: t.submodule?.sequence ?? null,
    subtopics: t.subtopics.map((s) => ({ id: s.id, sequence: s.sequence, name: s.name, description: s.description, type: s.type, plannedLecture: s.plannedLecture, estimatedMinutes: s.estimatedMinutes, reference: s.reference, expectedSessions: s.expectedSessions })),
  }));
}
