import { describe, expect, it } from "vitest";
import { toTranscript } from "@/components/students/overview/transcript-data";
import type { StudentAcademicRecord } from "@/modules/academics/shared";

const res = (o: object) => ({ id: "r", subjectCode: "C1", subjectName: "Maths", credits: 4, examinationName: "End Sem", academicYear: "2023-24", attemptNumber: 1, marksObtained: 70, maxMarks: 100, grade: "A", gradePoints: 9, outcome: "PASS", ...o });
const sem = (semester: number, sgpa: number | null, results: object[] = []) => ({ semester, academicYear: "2023-24", sgpa, credits: 20, creditsEarned: 16, backlogs: 0, results: results.map(res) });
const rec = (semesters: object[]) => ({ semesters }) as unknown as StudentAcademicRecord;

describe("toTranscript", () => {
  it("orders newest first and computes change from the previous semester", () => {
    const t = toTranscript(rec([sem(2, 8), sem(1, 7.5)]));
    expect(t.map((s) => s.semester)).toEqual([2, 1]);
    expect(t[0].change).toBeCloseTo(0.5);
    expect(t[1].change).toBeNull();
  });

  it("never treats a missing SGPA as zero", () => {
    const t = toTranscript(rec([sem(1, 7), sem(2, null), sem(3, 8)]));
    expect(t.find((s) => s.semester === 2)?.change).toBeNull();
    expect(t.find((s) => s.semester === 3)?.change).toBeNull();
  });

  it("counts results not passed and formats marks", () => {
    const [s] = toTranscript(rec([sem(1, 6, [{}, { id: "f", outcome: "FAIL", marksObtained: 20 }])]));
    expect(s.notPassed).toBe(1);
    expect(s.results[1].marks).toBe("20/100");
    expect(s.results[1].passed).toBe(false);
  });
});
