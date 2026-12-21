import { assignFaculty, assignmentSchema, correctRecord, correctionSchema, createSession, saveThreshold, sessionInputSchema, submitSession, markSchema, thresholdSchema } from "@/modules/attendance";
import type { Actor } from "@/lib/permissions/types";
import { COHORTS, STAFF, academicYearOf, type Cohort, type StudentDef } from "./catalog";
import { cohortStudents, deptOfCohort, subjectsFor } from "./academics";
import { CURRENT_AY, email } from "./config";
import type { Structure } from "./structure";
import { actorFor, addDays, attempt, created, existing, hashSeed, log, prisma, rng, TODAY, weekday } from "./runtime";

export async function seedThresholds(admin: Actor, structure: Structure): Promise<void> {
  // Department-level thresholds only: an institution-wide row would be shared with (and change) non-demo data.
  const wanted = [
    { level: "DEPARTMENT", departmentId: structure.deptId.CSE, minPercent: 75, note: "Computer Science: institutional minimum" },
    { level: "DEPARTMENT", departmentId: structure.deptId.ECE, minPercent: 80, note: "Electronics: laboratory-heavy programme" },
    { level: "DEPARTMENT", departmentId: structure.deptId.ME, minPercent: 75, note: "Mechanical: workshop sessions included" },
    { level: "PROGRAM", programId: structure.programId.MBA, minPercent: 80, note: "MBA: case-discussion programme" },
  ] as const;
  for (const w of wanted) {
    const present = await prisma.attendanceThreshold.count({ where: { level: w.level, departmentId: "departmentId" in w ? w.departmentId : null, programId: "programId" in w ? w.programId : null, effectiveTo: null } });
    if (present) existing("attendance thresholds");
    else await attempt(`threshold ${w.level}`, async () => {
      await saveThreshold(admin, thresholdSchema.parse(w));
      created("attendance thresholds");
    });
  }
}

const facultyPool = (dept: string) => STAFF.filter((s) => s.role === "FACULTY" && s.dept === dept);

function plan(c: Cohort): { semester: number; academicYear: string; sessions: number; start: string; step: number }[] {
  if (!c.currentSemester) return [];
  const out = [{ semester: c.currentSemester, academicYear: CURRENT_AY, sessions: 10, start: "2026-08-03", step: 13 }];
  if (c.currentSemester > 1) out.push({ semester: c.currentSemester - 1, academicYear: academicYearOf(c.admissionYear, c.currentSemester - 1), sessions: 5, start: "2026-01-12", step: 20 });
  return out;
}

export async function seedAttendance(admin: Actor, structure: Structure, all: StudentDef[], subjectIds: Map<string, string>): Promise<void> {
  const corrected = { count: 0 };
  for (const c of COHORTS) {
    const members = await cohortStudents(c, all);
    if (!members.length || !c.currentSemester) continue;
    const dept = deptOfCohort(c);
    const pool = facultyPool(dept);
    const sectionId = structure.sectionId[c.key];

    for (const p of plan(c)) {
      const subjects = subjectsFor(c, p.semester);
      for (const [si, subject] of subjects.entries()) {
        const subjectId = subjectIds.get(subject.key);
        if (!subjectId) continue;
        const def = pool[hashSeed(`${subject.key}-${c.key}`) % pool.length];
        const faculty = await actorFor(email(def.local));
        const assigned = await prisma.facultySubjectAssignment.findFirst({ where: { facultyId: faculty.userId, subjectId, sectionId, academicYear: p.academicYear }, select: { id: true } });
        if (!assigned) {
          await attempt(`assignment ${subject.code}/${c.key}`, async () => {
            await assignFaculty(admin, assignmentSchema.parse({ facultyId: faculty.userId, subjectId, sectionId, academicYear: p.academicYear }));
            created("faculty assignments");
          });
        } else existing("faculty assignments");

        for (let j = 0; j < p.sessions; j++) {
          const date = weekday(addDays(p.start, si + j * p.step));
          if (date > TODAY) continue;
          const already = await prisma.attendanceSession.findFirst({ where: { subjectId, sectionId, sessionDate: new Date(`${date}T00:00:00.000Z`), slot: 1 }, select: { status: true } });
          if (already?.status === "SUBMITTED") {
            existing("attendance sessions");
            continue;
          }
          await attempt(`session ${subject.code}/${c.key}/${date}`, async () => {
            const session = await createSession(faculty, sessionInputSchema.parse({ subjectId, sectionId, semester: p.semester, academicYear: p.academicYear, date, slot: 1, topic: `Lecture ${j + 1}: ${subject.name}` }));
            const marks = members.map((m) => {
              const r = rng(hashSeed(`${m.def.institutionalId}-${subject.code}-${date}`));
              const prob = Math.min(0.99, Math.max(0.3, m.def.attendance + ((hashSeed(subject.code) % 9) - 4) / 100));
              const status = r() < prob ? (r() < 0.08 ? ("LATE" as const) : ("PRESENT" as const)) : r() < 0.15 ? ("EXCUSED" as const) : ("ABSENT" as const);
              return { studentId: m.id, status };
            });
            const view = await submitSession(faculty, session.id, markSchema.parse({ marks }));
            created("attendance sessions");
            created("attendance records", marks.length);
            // A handful of corrections so the correction history has real entries.
            if (corrected.count < 8 && j === 3 && si === 0 && p.semester === c.currentSemester) {
              const absent = marks.find((m) => m.status === "ABSENT");
              if (absent) {
                await correctRecord(faculty, view.id, correctionSchema.parse({ studentId: absent.studentId, status: "EXCUSED", reason: "Medical certificate submitted after the session" }));
                corrected.count++;
                created("attendance corrections");
              }
            }
          });
        }
      }
    }
  }
  log("  attendance done");
}
