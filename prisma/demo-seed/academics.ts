import { allocateSubjects, allocateSubjectsSchema, commitMarksImport, createExamination, examinationSchema, listGradingSchemes, publishResults, saveGradingScheme, stageMarksImport } from "@/modules/academics";
import { createSubject, createSubjectSchema, saveOffering, offeringSchema } from "@/modules/subjects";
import type { Actor } from "@/lib/permissions/types";
import { academicYearOf, buildSubjects, resultSemesters, type Cohort, type DeptKey, type StudentDef, type SubjectDef, COHORTS } from "./catalog";
import { email } from "./config";
import type { Structure } from "./structure";
import { actorFor, attempt, created, existing, hashSeed, log, prisma, rng } from "./runtime";

export const ALL_SUBJECTS = buildSubjects();

const GROUP_OF_PROGRAM = { BTCSE: "CSE", BTAIML: "CSE", MCA: "MCA", BTECE: "ECE", BTME: "ME", MBA: "MGT" } as const;
export const deptOfCohort = (c: Cohort): DeptKey => ({ BTCSE: "CSE", BTAIML: "CSE", MCA: "CSE", BTECE: "ECE", BTME: "ME", MBA: "MGT" } as const)[c.program];

/** Subjects a cohort studies in a semester. */
export function subjectsFor(c: Cohort, semester: number): SubjectDef[] {
  const group = GROUP_OF_PROGRAM[c.program];
  return ALL_SUBJECTS.filter((s) => s.semester === semester && s.group === group);
}

export const examActor = (dept: DeptKey) => actorFor(email(`exam.${dept.toLowerCase()}`));

export async function seedSubjects(admin: Actor, structure: Structure): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  for (const def of ALL_SUBJECTS) {
    const home = structure.deptId[def.home];
    const found = await prisma.subject.findUnique({ where: { departmentId_code: { departmentId: home, code: def.code } }, select: { id: true } });
    let id = found?.id;
    if (found) existing("subjects");
    else {
      await attempt(`subject ${def.code}`, async () => {
        const row = await createSubject(admin, createSubjectSchema.parse({ departmentId: home, code: def.code, name: def.name, category: def.category, credits: def.credits, semester: def.semester, createOffering: true }));
        id = row.id;
        created("subjects");
      });
    }
    if (!id) continue;
    ids.set(def.key, id);
    for (const other of def.offeredBy.filter((d) => d !== def.home)) {
      const present = await prisma.subjectOffering.count({ where: { subjectId: id, departmentId: structure.deptId[other], semester: def.semester } });
      if (present) continue;
      await attempt(`offering ${def.code}/${other}`, async () => {
        await saveOffering(admin, id!, offeringSchema.parse({ departmentId: structure.deptId[other], semester: def.semester }));
        created("subject offerings");
      });
    }
  }
  return ids;
}

const BANDS = [
  { grade: "O", minPercent: 90, gradePoints: 10, isPass: true },
  { grade: "A+", minPercent: 80, gradePoints: 9, isPass: true },
  { grade: "A", minPercent: 70, gradePoints: 8, isPass: true },
  { grade: "B+", minPercent: 60, gradePoints: 7, isPass: true },
  { grade: "B", minPercent: 50, gradePoints: 6, isPass: true },
  { grade: "C", minPercent: 40, gradePoints: 5, isPass: true },
  { grade: "F", minPercent: 0, gradePoints: 0, isPass: false },
];
async function ensureGradingScheme(admin: Actor) {
  if ((await listGradingSchemes(admin)).length) return;
  await saveGradingScheme(admin, { code: "10-POINT", name: "10-point scale", maxGradePoint: 10, cgpaAttemptPolicy: "LATEST", cgpaIncludesFailed: false, goodStandingMinCgpa: 5, isDefault: true, bands: BANDS });
  created("grading schemes");
}

const cohortStudents = async (c: Cohort, all: StudentDef[]) => {
  const defs = all.filter((s) => s.cohort.key === c.key);
  const users = await prisma.user.findMany({ where: { email: { in: defs.map((d) => email(d.emailLocal)) } }, select: { id: true, email: true } });
  const byEmail = new Map(users.map((u) => [u.email, u.id]));
  return defs.flatMap((d) => (byEmail.has(email(d.emailLocal)) ? [{ def: d, id: byEmail.get(email(d.emailLocal))! }] : []));
};
export { cohortStudents };

export async function seedAllocations(admin: Actor, structure: Structure, all: StudentDef[], subjectIds: Map<string, string>): Promise<void> {
  for (const c of COHORTS) {
    const members = await cohortStudents(c, all);
    if (!members.length) continue;
    const semesters = [...new Set([...resultSemesters(c), ...(c.currentSemester ? [c.currentSemester] : [])])];
    for (const semester of semesters) {
      const ids = subjectsFor(c, semester).flatMap((s) => (subjectIds.get(s.key) ? [subjectIds.get(s.key)!] : []));
      if (!ids.length) continue;
      // Allocation writes an audit entry even when nothing changes, so skip cohorts that are already complete.
      const have = await prisma.subjectAllocation.count({ where: { studentId: { in: members.map((m) => m.id) }, subjectId: { in: ids }, semester } });
      if (have >= members.length * ids.length) {
        existing("subject allocations", have);
        continue;
      }
      await attempt(`allocation ${c.key} sem ${semester}`, async () => {
        const r = await allocateSubjects(admin, allocateSubjectsSchema.parse({ subjectIds: ids, semester, academicYear: academicYearOf(c.admissionYear, semester), studentIds: members.map((m) => m.id) }));
        created("subject allocations", r.created);
        existing("subject allocations", r.skipped);
      });
    }
  }
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const gauss = (r: () => number) => (r() + r() + r() - 1.5) * 2;

function marksCsv(rows: { id: string; code: string; marks: number }[]): Buffer {
  return Buffer.from(["Student ID,Subject Code,Marks Obtained,Max Marks", ...rows.map((r) => `${r.id},${r.code},${r.marks},100`)].join("\n"));
}
const MAPPING = { studentId: "Student ID", subjectCode: "Subject Code", marksObtained: "Marks Obtained", maxMarks: "Max Marks" };

async function runExam(actor: Actor, c: Cohort, structure: Structure, semester: number, name: string, academicYear: string, rows: { id: string; code: string; marks: number }[], publish: boolean) {
  if (!rows.length) return;
  const dept = deptOfCohort(c);
  const where = { programId: structure.programId[c.program], admissionYear: c.admissionYear, semester, academicYear, name };
  let exam = await prisma.examination.findFirst({ where, select: { id: true } });
  if (!exam) {
    const view = await createExamination(actor, examinationSchema.parse({ name, academicYear, semester, departmentId: structure.deptId[dept], programId: structure.programId[c.program], admissionYear: c.admissionYear, defaultMaxMarks: 100 }));
    exam = { id: view.id };
    created("examinations");
  } else existing("examinations");
  // Only rows that are not stored yet are imported, so a re-run (or a second section of the same cohort) adds what is missing.
  const have = await prisma.subjectResult.findMany({ where: { examinationId: exam.id }, select: { student: { select: { user: { select: { profile: { select: { institutionalId: true } } } } } }, subject: { select: { code: true } } } });
  const stored = new Set(have.map((h) => `${h.student.user.profile?.institutionalId}|${h.subject.code}`));
  const todo = rows.filter((r) => !stored.has(`${r.id}|${r.code}`));
  existing("results", rows.length - todo.length);
  if (!todo.length) return;
  rows = todo;
  const staged = await stageMarksImport(actor, exam.id, `${name.replace(/\s+/g, "-").toLowerCase()}-${c.key}-sem${semester}.csv`, marksCsv(rows));
  const outcome = await commitMarksImport(actor, staged.id, MAPPING);
  created("results", outcome.imported);
  if (publish) await publishResults(actor, exam.id);
}

/** Regular exams for completed semesters (published), supplementary attempts for some failures, and unpublished mid-semester drafts for current semesters. */
export async function seedResults(structure: Structure, all: StudentDef[]): Promise<void> {
  // An examination belongs to a program and admission year, so every section of that cohort sits it together.
  const groups = new Map<string, Cohort[]>();
  for (const c of COHORTS) groups.set(`${c.program}-${c.admissionYear}`, [...(groups.get(`${c.program}-${c.admissionYear}`) ?? []), c]);

  for (const cohorts of groups.values()) {
    const c = cohorts[0];
    const members = (await Promise.all(cohorts.map((x) => cohortStudents(x, all)))).flat();
    if (!members.length) continue;
    const dept = deptOfCohort(c);
    const actor = await examActor(dept);
    const difficulty = (code: string) => ((hashSeed(code) % 13) - 6);

    for (const semester of resultSemesters(c)) {
      const academicYear = academicYearOf(c.admissionYear, semester);
      const subjects = subjectsFor(c, semester);
      const rows: { id: string; code: string; marks: number }[] = [];
      const failed: { id: string; code: string }[] = [];
      const latest = semester === Math.max(...resultSemesters(c));
      for (const m of members) {
        const r = rng(hashSeed(`${m.def.institutionalId}-${semester}`));
        subjects.forEach((sub, i) => {
          // A few results are still outstanding in the latest semester, so "pending result" views have content.
          if (latest && !m.def.persona && (m.def.seq + i) % 17 === 0) return;
          const marks = Math.round(clamp(m.def.ability + gauss(r) * 9 + difficulty(sub.code), 12, 99));
          rows.push({ id: m.def.institutionalId, code: sub.code, marks });
          if (marks < 40) failed.push({ id: m.def.institutionalId, code: sub.code });
        });
      }
      await attempt(`results ${c.program}-${c.admissionYear} sem ${semester}`, () => runExam(actor, c, structure, semester, "End Semester Examination", academicYear, rows, true));
      if (failed.length) {
        const r = rng(hashSeed(`${c.program}-${c.admissionYear}-${semester}-supp`));
        const retake = failed.filter(() => r() < 0.65).map((f) => ({ id: f.id, code: f.code, marks: Math.round(clamp(41 + r() * 18, 40, 70)) }));
        if (retake.length) await attempt(`supplementary ${c.program}-${c.admissionYear} sem ${semester}`, () => runExam(actor, c, structure, semester, "Supplementary Examination", academicYear, retake, true));
      }
    }

    if (c.currentSemester) {
      const subjects = subjectsFor(c, c.currentSemester).slice(0, 3);
      const rows = members.flatMap((m) => {
        const r = rng(hashSeed(`${m.def.institutionalId}-mid`));
        return subjects.map((sub) => ({ id: m.def.institutionalId, code: sub.code, marks: Math.round(clamp(m.def.ability + gauss(r) * 8 + difficulty(sub.code), 10, 98)) }));
      });
      await attempt(`mid-semester ${c.program}-${c.admissionYear}`, () => runExam(actor, c, structure, c.currentSemester!, "Mid Semester Examination", academicYearOf(c.admissionYear, c.currentSemester!), rows, false));
    }
  }
  log("  results done");
}

export async function seedGrading(admin: Actor) {
  await ensureGradingScheme(admin);
}
