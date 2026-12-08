import { bandForGrade, bandForPercent, percentage, type GradeBandInput } from "./calc";
import { IMPORT_FIELDS, type ImportFieldKey, type ImportMapping, type ImportRowReport, type ImportValidation, type RowIssueKind } from "./shared";

/** One data row as staged from the file. `n` is its row number in the file (header = row 1 for a plain file). */
export interface StagedRow {
  n: number;
  c: string[];
}

export interface ValidationContext {
  defaultMaxMarks: number;
  bands: GradeBandInput[];
  /** Lower-cased institutional ID or admission number → student user id, for the examination's department and batch. */
  students: Map<string, string>;
  /** Lower-cased identifiers that exist but belong to another department or batch. */
  elsewhere: Set<string>;
  /** Upper-cased subject code → subject, restricted to the examination's department and semesters up to its own. */
  subjects: Map<string, { id: string }>;
  /** `studentId:subjectId` → result already recorded for this examination. */
  existing: Map<string, { id: string; publication: "DRAFT" | "PUBLISHED" }>;
  /** `studentId:subjectId` already passed in an earlier examination. */
  passedBefore: Set<string>;
  replaceDrafts: boolean;
}

export interface AcceptedRow {
  row: number;
  studentId: string;
  subjectId: string;
  marksObtained: number;
  maxMarks: number;
  grade: string;
  gradePoints: number;
  outcome: "PASS" | "FAIL";
  /** Existing draft that this row replaces. */
  replaces: string | null;
}

const NUMBER = /^\d+(\.\d+)?$/;

export function suggestMapping(headers: string[]): ImportMapping {
  const mapping: ImportMapping = {};
  const taken = new Set<string>();
  for (const field of IMPORT_FIELDS) {
    const hints: readonly string[] = field.hints;
    const exact = headers.find((h) => !taken.has(h) && hints.includes(h.toLowerCase().trim()));
    const partial = headers.find((h) => !taken.has(h) && hints.some((hint) => h.toLowerCase().includes(hint)));
    const match = exact ?? partial;
    if (match) {
      mapping[field.key] = match;
      taken.add(match);
    }
  }
  return mapping;
}

/** Mapping problems that stop the import before any row is looked at. */
export function mappingProblems(headers: string[], mapping: ImportMapping): string[] {
  const problems: string[] = [];
  for (const field of IMPORT_FIELDS) {
    const column = mapping[field.key];
    if (!column) {
      if (field.required) problems.push(`Map a column for "${field.label}"`);
    } else if (!headers.includes(column)) {
      problems.push(`Column "${column}" for "${field.label}" is not in the file`);
    }
  }
  const used = IMPORT_FIELDS.map((f) => mapping[f.key]).filter((c): c is string => !!c);
  if (new Set(used).size !== used.length) problems.push("Each file column can be mapped to one field only");
  return problems;
}

export function validateRows(
  headers: string[],
  staged: StagedRow[],
  mapping: ImportMapping,
  ctx: ValidationContext,
): { validation: ImportValidation; accepted: AcceptedRow[] } {
  const blocking = mappingProblems(headers, mapping);
  const index = (key: ImportFieldKey) => (mapping[key] ? headers.indexOf(mapping[key] as string) : -1);
  const col = Object.fromEntries(IMPORT_FIELDS.map((f) => [f.key, index(f.key)])) as Record<ImportFieldKey, number>;

  const reports: ImportRowReport[] = [];
  const accepted: AcceptedRow[] = [];
  const seen = new Map<string, number>();
  let replacesDrafts = 0;

  for (const { n, c } of staged) {
    const cell = (key: ImportFieldKey) => (col[key] >= 0 ? (c[col[key]] ?? "").trim() : "");
    const errors: string[] = [];
    let kind: RowIssueKind | null = null;
    const flag = (k: RowIssueKind, message: string) => {
      errors.push(message);
      // The most specific category wins for the summary counts.
      if (kind === null || (kind === "invalid" && k !== "invalid")) kind = k;
    };

    const studentRef = cell("studentId");
    const subjectRef = cell("subjectCode");
    let studentId: string | undefined;
    let subjectId: string | undefined;

    if (!studentRef) flag("invalid", "Student ID is missing");
    else {
      studentId = ctx.students.get(studentRef.toLowerCase());
      if (!studentId) {
        flag(
          "missing_student",
          ctx.elsewhere.has(studentRef.toLowerCase())
            ? `Student ${studentRef} does not belong to the selected department and batch`
            : `Student ${studentRef} was not found`,
        );
      }
    }

    if (!subjectRef) flag("invalid", "Subject code is missing");
    else {
      subjectId = ctx.subjects.get(subjectRef.toUpperCase())?.id;
      if (!subjectId) flag("invalid", `Subject ${subjectRef} is not part of the selected department and semester`);
    }

    const marksText = cell("marksObtained");
    let marks: number | undefined;
    if (!marksText) flag("invalid", "Marks obtained is missing");
    else if (!NUMBER.test(marksText)) flag("invalid", `Marks "${marksText}" is not a number`);
    else marks = Number(marksText);

    const maxText = cell("maxMarks");
    let max = ctx.defaultMaxMarks;
    if (maxText) {
      if (!NUMBER.test(maxText) || Number(maxText) <= 0) flag("invalid", `Maximum marks "${maxText}" must be a positive number`);
      else max = Number(maxText);
    }
    if (marks !== undefined && marks > max) flag("invalid", `Marks ${marks} exceed the maximum of ${max}`);

    const gradeText = cell("grade");
    let band: GradeBandInput | null = null;
    if (gradeText) {
      band = bandForGrade(ctx.bands, gradeText);
      if (!band) flag("invalid", `Grade "${gradeText}" is not in the grading scheme`);
    } else if (marks !== undefined && marks <= max) {
      band = bandForPercent(ctx.bands, percentage(marks, max));
      if (!band) flag("invalid", "No grade band covers these marks");
    }

    const resultText = cell("result");
    if (resultText && band) {
      const claimed = /^(p|pass|passed)$/i.test(resultText) ? "PASS" : /^(f|fail|failed)$/i.test(resultText) ? "FAIL" : null;
      if (!claimed) flag("invalid", `Result status "${resultText}" must be Pass or Fail`);
      else if ((claimed === "PASS") !== band.isPass) flag("invalid", `Result status ${resultText} conflicts with grade ${band.grade}`);
    }

    let replaces: string | null = null;
    if (studentId && subjectId) {
      const key = `${studentId}:${subjectId}`;
      const firstRow = seen.get(key);
      if (firstRow !== undefined) flag("duplicate", `Duplicate of row ${firstRow}: same student and subject in this file`);
      else seen.set(key, n);

      const existing = ctx.existing.get(key);
      if (existing?.publication === "PUBLISHED") {
        flag("published", "A published result already exists for this student, subject and examination");
      } else if (existing) {
        if (ctx.replaceDrafts) replaces = existing.id;
        else flag("duplicate", "A draft result already exists for this student, subject and examination");
      } else if (ctx.passedBefore.has(key)) {
        flag("invalid", "The student has already passed this subject in an earlier attempt");
      }
    }

    reports.push({
      row: n,
      studentId: studentRef,
      subjectCode: subjectRef,
      status: kind ?? "valid",
      errors,
      cells: Object.fromEntries(headers.map((h, i) => [h, c[i] ?? ""])),
    });

    if (!kind && studentId && subjectId && marks !== undefined && band) {
      if (replaces) replacesDrafts += 1;
      accepted.push({
        row: n,
        studentId,
        subjectId,
        marksObtained: marks,
        maxMarks: max,
        grade: band.grade,
        gradePoints: band.gradePoints,
        outcome: band.isPass ? "PASS" : "FAIL",
        replaces,
      });
    }
  }

  const count = (status: ImportRowReport["status"]) => reports.filter((r) => r.status === status).length;
  return {
    accepted: blocking.length ? [] : accepted,
    validation: {
      total: reports.length,
      valid: blocking.length ? 0 : accepted.length,
      invalid: count("invalid"),
      duplicates: count("duplicate"),
      missingStudents: count("missing_student"),
      published: count("published"),
      replacesDrafts: blocking.length ? 0 : replacesDrafts,
      blocking,
      rows: reports,
    },
  };
}

function csvCell(value: string): string {
  let text = value;
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** CSV of every row that cannot be imported, with its reasons, for correction and re-upload. */
export function invalidRowsCsv(headers: string[], rows: ImportRowReport[]): string {
  const bad = rows.filter((r) => r.status !== "valid");
  const lines = bad.map((r) => [String(r.row), ...headers.map((h) => r.cells[h] ?? ""), r.errors.join("; ")].map(csvCell).join(","));
  return [["Row", ...headers, "Errors"].map(csvCell).join(","), ...lines].join("\n");
}
