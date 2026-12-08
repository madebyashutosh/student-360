import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { percentage, type CgpaPolicy, type GradeBandInput, type ResultFact } from "./calc";
import { toNumber, type GradingSchemeView, type ResultView } from "./shared";

type Db = Prisma.TransactionClient | typeof prisma;

export const resultSelect = {
  id: true,
  studentId: true,
  attemptNumber: true,
  marksObtained: true,
  maxMarks: true,
  grade: true,
  gradePoints: true,
  outcome: true,
  publication: true,
  publishedAt: true,
  subject: { select: { id: true, code: true, name: true, credits: true, semester: true } },
  examination: { select: { id: true, name: true, semester: true, academicYear: true } },
} satisfies Prisma.SubjectResultSelect;

export type ResultRow = Prisma.SubjectResultGetPayload<{ select: typeof resultSelect }>;

export function toFact(r: ResultRow): ResultFact {
  return {
    subjectId: r.subject.id,
    subjectCode: r.subject.code,
    subjectName: r.subject.name,
    credits: toNumber(r.subject.credits),
    subjectSemester: r.subject.semester,
    examinationId: r.examination.id,
    examinationName: r.examination.name,
    examSemester: r.examination.semester,
    academicYear: r.examination.academicYear,
    attemptNumber: r.attemptNumber,
    marksObtained: toNumber(r.marksObtained),
    maxMarks: toNumber(r.maxMarks),
    grade: r.grade,
    gradePoints: toNumber(r.gradePoints),
    outcome: r.outcome,
  };
}

export function toResultView(r: ResultRow): ResultView {
  const fact = toFact(r);
  return {
    ...fact,
    id: r.id,
    publication: r.publication,
    publishedAt: r.publishedAt,
    percent: Math.round(percentage(fact.marksObtained, fact.maxMarks) * 10) / 10,
  };
}

const schemeInclude = { bands: { orderBy: { minPercent: "desc" } } } satisfies Prisma.GradingSchemeInclude;
type SchemeRow = Prisma.GradingSchemeGetPayload<{ include: typeof schemeInclude }>;

export function toSchemeView(s: SchemeRow): GradingSchemeView {
  return {
    id: s.id,
    code: s.code,
    name: s.name,
    isDefault: s.isDefault,
    maxGradePoint: toNumber(s.maxGradePoint),
    cgpaAttemptPolicy: s.cgpaAttemptPolicy,
    cgpaIncludesFailed: s.cgpaIncludesFailed,
    goodStandingMinCgpa: toNumber(s.goodStandingMinCgpa),
    bands: s.bands.map(toBand),
  };
}

export const toBand = (b: { grade: string; minPercent: { toString(): string }; gradePoints: { toString(): string }; isPass: boolean }): GradeBandInput => ({
  grade: b.grade,
  minPercent: toNumber(b.minPercent),
  gradePoints: toNumber(b.gradePoints),
  isPass: b.isPass,
});

export async function listSchemes(db: Db = prisma): Promise<GradingSchemeView[]> {
  const rows = await db.gradingScheme.findMany({ include: schemeInclude, orderBy: [{ isDefault: "desc" }, { name: "asc" }] });
  return rows.map(toSchemeView);
}

/** Institution-wide CGPA rules come from the default grading scheme. */
export async function loadPolicy(db: Db = prisma): Promise<{ policy: CgpaPolicy; maxGradePoint: number }> {
  const scheme = await db.gradingScheme.findFirst({ where: { isDefault: true }, include: schemeInclude });
  if (!scheme) {
    // Nothing configured yet: neutral rules until an administrator sets a default scheme.
    return { policy: { attemptPolicy: "LATEST", includesFailed: false, goodStandingMinCgpa: 0 }, maxGradePoint: 10 };
  }
  return {
    policy: {
      attemptPolicy: scheme.cgpaAttemptPolicy,
      includesFailed: scheme.cgpaIncludesFailed,
      goodStandingMinCgpa: toNumber(scheme.goodStandingMinCgpa),
    },
    maxGradePoint: toNumber(scheme.maxGradePoint),
  };
}
