import type { StudentAcademicRecord } from "@/modules/academics/shared";
import type { TranscriptSemester } from "./transcript";

/** Newest semester first; a change is only computed when both SGPAs exist (missing is never zero). */
export function toTranscript(record: StudentAcademicRecord): TranscriptSemester[] {
  const asc = [...record.semesters].sort((a, b) => a.semester - b.semester);
  return asc
    .map((s, i) => {
      const before = asc[i - 1]?.sgpa ?? null;
      return {
        semester: s.semester,
        academicYear: s.academicYear,
        sgpa: s.sgpa,
        change: before !== null && s.sgpa !== null ? s.sgpa - before : null,
        credits: s.credits,
        creditsEarned: s.creditsEarned,
        backlogs: s.backlogs,
        notPassed: s.results.filter((r) => r.outcome === "FAIL").length,
        results: s.results.map((r) => ({ id: r.id, code: r.subjectCode, name: r.subjectName, credits: r.credits, marks: `${r.marksObtained}/${r.maxMarks}`, grade: r.grade, points: r.gradePoints, passed: r.outcome === "PASS", examination: `${r.examinationName}, ${r.academicYear}`, attempt: r.attemptNumber })),
      };
    })
    .reverse();
}

