import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import { can } from "@/lib/permissions";
import type { Actor } from "@/lib/permissions/types";
import { canAccessModule, studentScopeFilter, withStudentIdentity } from "@/modules/access";
import { recordAudit } from "@/modules/audit";
import { loadStructure } from "@/modules/institution";
import {
  academicStanding,
  activeBacklogSubjects,
  backlogRecords,
  bandForGrade,
  bandForPercent,
  cgpa,
  percentage,
  progression,
  semesterSummaries,
  type ResultFact,
} from "./calc";
import { loadPolicy, resultSelect, toBand, toFact, toResultView, type ResultRow } from "./facts";
import type { EditResultInput } from "./schemas";
import { MODULE, auditActor, authorizeAcademics, authorizeStudentAcademics, departmentScope } from "./scope";
import {
  toNumber,
  type AcademicDashboard,
  type AcademicFilterOptions,
  type AcademicFilters,
  type ResultView,
  type SemesterBlock,
  type StudentAcademicRecord,
} from "./shared";

function blocks(rows: ResultRow[]): SemesterBlock[] {
  const facts = rows.map(toFact);
  const views = new Map(rows.map((r) => [`${r.subject.id}:${r.attemptNumber}`, toResultView(r)]));
  return semesterSummaries(facts).map((s) => {
    const results: ResultView[] = facts
      .filter((f) => f.subjectSemester === s.semester)
      .sort((a, b) => a.subjectCode.localeCompare(b.subjectCode) || a.attemptNumber - b.attemptNumber)
      .flatMap((f) => views.get(`${f.subjectId}:${f.attemptNumber}`) ?? []);
    return { semester: s.semester, academicYear: s.academicYear, sgpa: s.sgpa, credits: s.credits, creditsEarned: s.creditsEarned, backlogs: s.backlogs, results };
  });
}

/**
 * A student's full academic record. Everyone sees published results; unpublished (draft) results are
 * included only for viewers who may manage marks, and never feed the overview, trends or backlogs.
 */
export async function getStudentAcademicRecord(actor: Actor, studentId: string): Promise<StudentAcademicRecord> {
  const resource = await authorizeStudentAcademics(actor, studentId, "VIEW", "academics:read");
  const canManage =
    can(withStudentIdentity(actor), "academics:write", resource) && (await canAccessModule(actor, MODULE, "EDIT"));

  const [user, rows, allocations, mappings, { policy, maxGradePoint }] = await Promise.all([
    prisma.user.findUnique({
      where: { id: studentId },
      select: {
        name: true,
        profile: { select: { institutionalId: true, department: { select: { name: true, school: { select: { name: true } } } } } },
        studentProfile: { select: { admissionYear: true, semester: true, section: { select: { name: true, program: { select: { name: true } } } } } },
      },
    }),
    prisma.subjectResult.findMany({
      where: { studentId, ...(canManage ? {} : { publication: "PUBLISHED" }) },
      select: resultSelect,
      orderBy: [{ subject: { semester: "asc" } }, { attemptNumber: "asc" }],
    }),
    prisma.subjectAllocation.findMany({
      where: { studentId },
      include: { subject: { select: { code: true, name: true, credits: true } } },
      orderBy: [{ semester: "asc" }, { subject: { code: "asc" } }],
    }),
    prisma.studentAcademicMapping.findMany({
      where: { studentId },
      include: { department: { select: { name: true } }, section: { select: { name: true, admissionYear: true, program: { select: { name: true } } } } },
      orderBy: { effectiveFrom: "desc" },
    }),
    loadPolicy(),
  ]);
  if (!user?.studentProfile) throw AppError.notFound("Student not found");

  const published = rows.filter((r) => r.publication === "PUBLISHED");
  const drafts = rows.filter((r) => r.publication === "DRAFT");
  const facts = published.map(toFact);
  const summaries = semesterSummaries(facts);
  const currentCgpa = cgpa(facts, policy);
  const activeBacklogs = activeBacklogSubjects(facts).length;
  const dept = user.profile?.department ?? null;

  return {
    overview: {
      student: {
        id: studentId,
        name: user.name,
        institutionalId: user.profile?.institutionalId ?? null,
        school: dept?.school?.name ?? null,
        department: dept?.name ?? null,
        program: user.studentProfile.section?.program.name ?? null,
        admissionYear: user.studentProfile.admissionYear,
        section: user.studentProfile.section?.name ?? null,
        currentSemester: user.studentProfile.semester,
      },
      semestersCompleted: summaries.length,
      standing: academicStanding(currentCgpa, activeBacklogs, policy),
      cgpa: currentCgpa,
      latestSgpa: [...summaries].reverse().find((s) => s.sgpa !== null)?.sgpa ?? null,
      activeBacklogs,
      policy,
      maxGradePoint,
    },
    semesters: blocks(published),
    drafts: blocks(drafts),
    backlogs: backlogRecords(facts),
    progression: progression(facts, policy),
    allocations: allocations.map((a) => ({
      id: a.id,
      subjectId: a.subjectId,
      subjectCode: a.subject.code,
      subjectName: a.subject.name,
      credits: toNumber(a.subject.credits),
      semester: a.semester,
      academicYear: a.academicYear,
    })),
    mappings: mappings.map((m) => ({
      id: m.id,
      department: m.department?.name ?? null,
      program: m.section?.program.name ?? null,
      admissionYear: m.section?.admissionYear ?? null,
      section: m.section?.name ?? null,
      semester: m.semester,
      from: m.effectiveFrom,
      to: m.effectiveTo,
    })),
    canManage,
  };
}

// ---------- publication ----------

async function loadExam(id: string) {
  const exam = await prisma.examination.findUnique({ where: { id }, include: { gradingScheme: { include: { bands: true } } } });
  if (!exam) throw AppError.notFound("Examination not found");
  return exam;
}

export interface ExaminationReview {
  drafts: number;
  published: number;
  students: number;
  subjects: { code: string; name: string; results: number; passed: number; failed: number; averagePercent: number }[];
}

/** Subject-wise summary of unpublished results, for the review before publishing. */
export async function reviewExamination(actor: Actor, examinationId: string, importId?: string): Promise<ExaminationReview> {
  const exam = await loadExam(examinationId);
  await authorizeAcademics(actor, "VIEW", "academics:write", { departmentId: exam.departmentId });
  const rows = await prisma.subjectResult.findMany({
    where: { examinationId, publication: "DRAFT", ...(importId ? { importId } : {}) },
    select: { studentId: true, marksObtained: true, maxMarks: true, outcome: true, subject: { select: { code: true, name: true } } },
  });
  const bySubject = new Map<string, { code: string; name: string; results: number; passed: number; failed: number; percent: number }>();
  for (const r of rows) {
    const entry = bySubject.get(r.subject.code) ?? { code: r.subject.code, name: r.subject.name, results: 0, passed: 0, failed: 0, percent: 0 };
    entry.results += 1;
    if (r.outcome === "PASS") entry.passed += 1;
    else entry.failed += 1;
    entry.percent += percentage(toNumber(r.marksObtained), toNumber(r.maxMarks));
    bySubject.set(r.subject.code, entry);
  }
  return {
    drafts: rows.length,
    published: await prisma.subjectResult.count({ where: { examinationId, publication: "PUBLISHED" } }),
    students: new Set(rows.map((r) => r.studentId)).size,
    subjects: [...bySubject.values()]
      .sort((a, b) => a.code.localeCompare(b.code))
      .map((s) => ({ code: s.code, name: s.name, results: s.results, passed: s.passed, failed: s.failed, averagePercent: Math.round((s.percent / s.results) * 10) / 10 })),
  };
}

/** Publishes the examination's draft results (optionally just one import) so students can see them. */
export async function publishResults(actor: Actor, examinationId: string, options: { importId?: string } = {}): Promise<{ published: number }> {
  const exam = await loadExam(examinationId);
  await authorizeAcademics(actor, "APPROVE", "academics:publish", { departmentId: exam.departmentId });
  return prisma.$transaction(
    async (tx) => {
      const where: Prisma.SubjectResultWhereInput = { examinationId, publication: "DRAFT", ...(options.importId ? { importId: options.importId } : {}) };
      const students = await tx.subjectResult.findMany({ where, select: { studentId: true }, distinct: ["studentId"] });
      const { count } = await tx.subjectResult.updateMany({
        where,
        data: { publication: "PUBLISHED", publishedAt: new Date(), publishedById: actor.userId, updatedById: actor.userId },
      });
      if (count === 0) throw AppError.conflict("There are no unpublished results to publish");
      await recordAudit(tx, {
        actor: auditActor(actor),
        action: "RESULTS_PUBLISHED",
        targetType: "EXAMINATION",
        targetId: examinationId,
        targetLabel: `${exam.name} · Sem ${exam.semester} · ${exam.admissionYear}`,
        summary: `Published ${count} result(s) for ${students.length} student(s): ${exam.name}, semester ${exam.semester}, admission year ${exam.admissionYear}`,
        changes: { results: count, students: students.length, importId: options.importId ?? null },
      });
      return { published: count };
    },
    { isolationLevel: "Serializable" },
  );
}

/** Returns published results to draft. Restricted to administrators and always requires a reason. */
export async function withdrawResults(actor: Actor, examinationId: string, reason: string, options: { importId?: string } = {}): Promise<{ withdrawn: number }> {
  const exam = await loadExam(examinationId);
  await authorizeAcademics(actor, "MANAGE", "academics:configure", { departmentId: exam.departmentId });
  return prisma.$transaction(
    async (tx) => {
      const { count } = await tx.subjectResult.updateMany({
        where: { examinationId, publication: "PUBLISHED", ...(options.importId ? { importId: options.importId } : {}) },
        data: { publication: "DRAFT", publishedAt: null, publishedById: null, updatedById: actor.userId },
      });
      if (count === 0) throw AppError.conflict("There are no published results to withdraw");
      await recordAudit(tx, {
        actor: auditActor(actor),
        action: "RESULTS_UNPUBLISHED",
        targetType: "EXAMINATION",
        targetId: examinationId,
        targetLabel: `${exam.name} · Sem ${exam.semester} · ${exam.admissionYear}`,
        summary: `Withdrew ${count} published result(s): ${exam.name}, semester ${exam.semester}. Reason: ${reason}`,
        changes: { results: count, reason, importId: options.importId ?? null },
      });
      return { withdrawn: count };
    },
    { isolationLevel: "Serializable" },
  );
}

/** Corrects an unpublished result. Published results are never edited in place; withdraw them first. */
export async function editDraftResult(actor: Actor, resultId: string, input: EditResultInput): Promise<ResultView> {
  const existing = await prisma.subjectResult.findUnique({
    where: { id: resultId },
    include: { examination: { include: { gradingScheme: { include: { bands: true } } } } },
  });
  if (!existing) throw AppError.notFound("Result not found");
  await authorizeAcademics(actor, "EDIT", "academics:write", { departmentId: existing.examination.departmentId, studentId: existing.studentId });
  if (existing.publication !== "DRAFT") throw AppError.conflict("Published results cannot be edited. An administrator must withdraw them first.");

  const max = input.maxMarks ?? toNumber(existing.maxMarks);
  if (input.marksObtained > max) throw AppError.validation("Marks obtained cannot exceed the maximum marks");
  const bands = existing.examination.gradingScheme.bands.map(toBand);
  const band = input.grade ? bandForGrade(bands, input.grade) : bandForPercent(bands, percentage(input.marksObtained, max));
  if (!band) throw AppError.validation(input.grade ? `Grade ${input.grade} is not in the grading scheme` : "No grade band covers these marks");

  return prisma.$transaction(async (tx) => {
    const updated = await tx.subjectResult.update({
      where: { id: resultId },
      data: {
        marksObtained: input.marksObtained,
        maxMarks: max,
        grade: band.grade,
        gradePoints: band.gradePoints,
        outcome: band.isPass ? "PASS" : "FAIL",
        updatedById: actor.userId,
      },
      select: resultSelect,
    });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "RESULT_EDITED",
      targetType: "STUDENT",
      targetId: existing.studentId,
      targetLabel: updated.subject.code,
      summary: `Edited draft result for ${updated.subject.code} (${updated.examination.name})`,
      changes: {
        before: { marks: toNumber(existing.marksObtained), max: toNumber(existing.maxMarks), grade: existing.grade, outcome: existing.outcome },
        after: { marks: input.marksObtained, max, grade: band.grade, outcome: band.isPass ? "PASS" : "FAIL" },
      },
    });
    return toResultView(updated);
  });
}

// ---------- dashboard ----------

function studentWhere(actor: Actor, filters: AcademicFilters): Prisma.UserWhereInput {
  const scope = studentScopeFilter(actor, "academics:read");
  const student: Prisma.StudentProfileWhereInput = {
    ...(filters.program || filters.year ? { section: { ...(filters.program ? { programId: filters.program } : {}), ...(filters.year ? { admissionYear: filters.year } : {}) } } : {}),
    // Sections are matched by id so equal labels in other programs ors are never mixed in.
    ...(filters.section ? { sectionId: filters.section } : {}),
    ...(filters.semester ? { semester: filters.semester } : {}),
  };
  return {
    AND: [
      { roles: { some: { role: "STUDENT" } }, studentProfile: { is: student } },
      ...(scope ? [scope] : []),
      ...(filters.dept ? [{ profile: { departmentId: filters.dept } }] : []),
      ...(filters.school ? [{ profile: { department: { schoolId: filters.school } } }] : []),
    ],
  };
}

function assertStaff(actor: Actor) {
  if (actor.roles.every((r) => r === "STUDENT")) throw AppError.forbidden();
}

const mean = (values: number[]) => (values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 100) / 100 : null);

export async function getAcademicDashboard(actor: Actor, filters: AcademicFilters = {}): Promise<AcademicDashboard> {
  await authorizeAcademics(actor, "VIEW", "academics:read", {});
  assertStaff(actor);
  const where = studentWhere(actor, filters);
  const students = await prisma.user.findMany({ where, select: { id: true }, take: 5000 });
  const ids = students.map((s) => s.id);
  const [rows, { policy }] = await Promise.all([
    prisma.subjectResult.findMany({ where: { studentId: { in: ids }, publication: "PUBLISHED" }, select: resultSelect }),
    loadPolicy(),
  ]);

  const byStudent = new Map<string, ResultFact[]>();
  for (const r of rows) byStudent.set(r.studentId, [...(byStudent.get(r.studentId) ?? []), toFact(r)]);

  const latestSgpas: number[] = [];
  const cgpas: number[] = [];
  let withBacklogs = 0;
  const semesterAgg = new Map<number, { students: number; sgpas: number[]; passed: number; total: number }>();
  for (const facts of byStudent.values()) {
    const summaries = semesterSummaries(facts);
    const latest = [...summaries].reverse().find((s) => s.sgpa !== null)?.sgpa;
    if (latest !== undefined && latest !== null) latestSgpas.push(latest);
    const c = cgpa(facts, policy);
    if (c !== null) cgpas.push(c);
    if (activeBacklogSubjects(facts).length) withBacklogs += 1;
    for (const s of summaries) {
      const agg = semesterAgg.get(s.semester) ?? { students: 0, sgpas: [], passed: 0, total: 0 };
      agg.students += 1;
      if (s.sgpa !== null) agg.sgpas.push(s.sgpa);
      semesterAgg.set(s.semester, agg);
    }
    for (const f of facts.filter((x) => x.attemptNumber === 1)) {
      const agg = semesterAgg.get(f.subjectSemester);
      if (!agg) continue;
      agg.total += 1;
      if (f.outcome === "PASS") agg.passed += 1;
    }
  }

  const writeScope = departmentScope(actor, "academics:write");
  const pendingDrafts =
    writeScope && writeScope.length === 0
      ? 0
      : await prisma.subjectResult.count({
          where: { publication: "DRAFT", studentId: { in: ids } },
        });

  return {
    totalStudents: ids.length,
    withPublishedResults: byStudent.size,
    withActiveBacklogs: withBacklogs,
    averageSgpa: mean(latestSgpas),
    averageCgpa: mean(cgpas),
    semesters: [...semesterAgg.entries()]
      .sort(([a], [b]) => a - b)
      .map(([semester, a]) => ({
        semester,
        students: a.students,
        averageSgpa: mean(a.sgpas),
        passRate: a.total ? Math.round((a.passed / a.total) * 1000) / 10 : null,
      })),
    pendingDrafts,
  };
}

export interface ResultCompleteness {
  activeStudents: number;
  /** Active students past their first semester with no published result for the semester they last completed. */
  missingLatestSemester: number;
  /** Per examination semester: how many results are published and how many still wait as drafts. */
  bySemester: { semester: number; published: number; drafts: number }[];
}

/** Result completion for the actor's own students and examinations (department-scoped for department staff). */
export async function getResultCompleteness(actor: Actor): Promise<ResultCompleteness> {
  await authorizeAcademics(actor, "VIEW", "academics:read", {});
  assertStaff(actor);
  const examScope = departmentScope(actor, "academics:read");
  const students = await prisma.studentProfile.findMany({
    where: { academicStatus: "ACTIVE", user: studentWhere(actor, {}) },
    select: { userId: true, semester: true },
    take: 5000,
  });
  const ids = students.map((s) => s.userId);
  const [groups, exams, covered] = await Promise.all([
    prisma.subjectResult.groupBy({
      by: ["examinationId", "publication"],
      where: { studentId: { in: ids }, ...(examScope ? { examination: { departmentId: { in: examScope } } } : {}) },
      _count: { _all: true },
    }),
    prisma.examination.findMany({ where: examScope ? { departmentId: { in: examScope } } : {}, select: { id: true, semester: true } }),
    prisma.subjectResult.findMany({
      where: { studentId: { in: ids }, publication: "PUBLISHED" },
      select: { studentId: true, examination: { select: { semester: true } } },
      distinct: ["studentId", "examinationId"],
    }),
  ]);
  const semesterOf = new Map(exams.map((e) => [e.id, e.semester]));
  const bySemester = new Map<number, { semester: number; published: number; drafts: number }>();
  for (const g of groups) {
    const semester = semesterOf.get(g.examinationId);
    if (semester === undefined) continue;
    const row = bySemester.get(semester) ?? { semester, published: 0, drafts: 0 };
    if (g.publication === "PUBLISHED") row.published += g._count._all;
    else row.drafts += g._count._all;
    bySemester.set(semester, row);
  }
  const have = new Set(covered.map((c) => `${c.studentId}:${c.examination.semester}`));
  const missing = students.filter((s) => s.semester !== null && s.semester > 1 && !have.has(`${s.userId}:${s.semester - 1}`)).length;
  return { activeStudents: students.length, missingLatestSemester: missing, bySemester: [...bySemester.values()].sort((a, b) => a.semester - b.semester) };
}

export async function getAcademicFilterOptions(actor: Actor): Promise<AcademicFilterOptions> {
  await authorizeAcademics(actor, "VIEW", "academics:read", {});
  assertStaff(actor);
  // Inactive entries stay filterable: results of completeds remain reportable.
  const structure = await loadStructure({ includeInactive: true, departmentIds: departmentScope(actor, "academics:read") });
  const uniq = <T>(values: T[]) => [...new Set(values)];
  return {
    schools: structure.schools.map(({ id, name }) => ({ id, name })),
    departments: structure.departments.map(({ id, name, code, schoolId }) => ({ id, name, code, schoolId })),
    semesters: uniq(structure.semesters.map((m) => m.number)).sort((x, y) => x - y),
    structure,
  };
}
