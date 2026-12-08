import { describe, expect, it } from "vitest";
import {
  academicStanding,
  activeBacklogSubjects,
  backlogRecords,
  cgpa,
  progression,
  semesterSummaries,
  validateBands,
  weightedAverage,
  type CgpaPolicy,
  type GradeBandInput,
  type ResultFact,
} from "@/modules/academics/calc";

const fact = (over: Partial<ResultFact>): ResultFact => ({
  subjectId: "s1",
  subjectCode: "S1",
  subjectName: "Subject 1",
  credits: 4,
  subjectSemester: 1,
  examinationId: "e1",
  examinationName: "Exam",
  examSemester: 1,
  academicYear: "2024-25",
  attemptNumber: 1,
  marksObtained: 80,
  maxMarks: 100,
  grade: "A",
  gradePoints: 8,
  outcome: "PASS",
  ...over,
});

const policy: CgpaPolicy = { attemptPolicy: "LATEST", includesFailed: false, goodStandingMinCgpa: 5 };

const bands: GradeBandInput[] = [
  { grade: "A", minPercent: 60, gradePoints: 8, isPass: true },
  { grade: "P", minPercent: 40, gradePoints: 5, isPass: true },
  { grade: "F", minPercent: 0, gradePoints: 0, isPass: false },
];

describe("SGPA / CGPA", () => {
  it("weights SGPA by credits", () => {
    expect(weightedAverage([{ credits: 4, gradePoints: 10 }, { credits: 2, gradePoints: 4 }])).toBe(8);
    expect(weightedAverage([])).toBeNull();
  });

  it("computes CGPA credit-weighted, not as a mean of SGPAs", () => {
    const rows = [
      fact({ subjectId: "a", credits: 2, gradePoints: 10, subjectSemester: 1 }),
      fact({ subjectId: "b", credits: 8, gradePoints: 6, subjectSemester: 2, examSemester: 2 }),
    ];
    const sgpas = semesterSummaries(rows).map((s) => s.sgpa);
    expect(sgpas).toEqual([10, 6]);
    expect(cgpa(rows, policy)).toBe(6.8);
  });

  it("uses the latest attempt, or the best when configured", () => {
    const rows = [
      fact({ attemptNumber: 1, gradePoints: 0, grade: "F", outcome: "FAIL", marksObtained: 20 }),
      fact({ attemptNumber: 2, gradePoints: 5, grade: "P", outcome: "PASS", marksObtained: 45 }),
    ];
    expect(cgpa(rows, policy)).toBe(5);
    expect(cgpa(rows, { ...policy, attemptPolicy: "BEST" })).toBe(5);
    const regress = [rows[1], { ...rows[0], attemptNumber: 3 }];
    expect(cgpa(regress, { ...policy, includesFailed: true })).toBe(0);
    expect(cgpa(regress, { ...policy, attemptPolicy: "BEST", includesFailed: true })).toBe(5);
  });

  it("excludes failed subjects unless the scheme includes them", () => {
    const rows = [fact({ subjectId: "a" }), fact({ subjectId: "b", gradePoints: 0, outcome: "FAIL", grade: "F" })];
    expect(cgpa(rows, policy)).toBe(8);
    expect(cgpa(rows, { ...policy, includesFailed: true })).toBe(4);
  });
});

describe("backlogs", () => {
  const failed = fact({ gradePoints: 0, grade: "F", outcome: "FAIL" });
  const cleared = fact({ attemptNumber: 2, examSemester: 2, examinationId: "e2" });

  it("is active while the latest attempt fails and keeps history once cleared", () => {
    expect(activeBacklogSubjects([failed])).toEqual(["s1"]);
    expect(activeBacklogSubjects([failed, cleared])).toEqual([]);
    const [record] = backlogRecords([failed, cleared]);
    expect(record.attempts).toHaveLength(2);
  });

  it("tracks backlog progression by semester", () => {
    const points = progression([failed, cleared], policy);
    expect(points.map((p) => p.activeBacklogs)).toEqual([1, 0]);
  });
});

describe("grading scheme validation and standing", () => {
  it("accepts a coherent scheme and flags broken ones", () => {
    expect(validateBands(bands)).toEqual([]);
    expect(validateBands([])).not.toEqual([]);
    expect(validateBands(bands.filter((b) => b.minPercent !== 0)).join()).toMatch(/0%/);
    expect(validateBands([{ grade: "A", minPercent: 0, gradePoints: 5, isPass: true }, { grade: "B", minPercent: 50, gradePoints: 3, isPass: true }]).join()).toMatch(/fewer/);
  });

  it("derives standing from CGPA and backlogs", () => {
    expect(academicStanding(null, 0, policy)).toBe("NO_RESULTS");
    expect(academicStanding(7, 0, policy)).toBe("GOOD");
    expect(academicStanding(7, 2, policy)).toBe("BACKLOGS");
    expect(academicStanding(4, 0, policy)).toBe("BELOW_THRESHOLD");
  });
});
