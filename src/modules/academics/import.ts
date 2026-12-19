import { createHash } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import { buildTemplate } from "@/lib/import/workbook";
import type { Actor } from "@/lib/permissions/types";
import { recordAudit } from "@/modules/audit";
import { toBand } from "./facts";
import { parseTable } from "./file-parse";
import { suggestMapping, validateRows, type AcceptedRow, type StagedRow, type ValidationContext } from "./import-validate";
import { auditActor, authorizeAcademics, departmentScope } from "./scope";
import {
  MARKS_IMPORT_LIMITS,
  type ImportMapping,
  type ImportValidation,
  type MarksImportStage,
  type MarksImportSummary,
} from "./shared";

type Db = Prisma.TransactionClient | typeof prisma;

const examSelect = {
  id: true,
  name: true,
  semester: true,
  programId: true,
  admissionYear: true,
  academicYear: true,
  departmentId: true,
  defaultMaxMarks: true,
  gradingScheme: { select: { bands: true } },
} satisfies Prisma.ExaminationSelect;

type ExamRow = Prisma.ExaminationGetPayload<{ select: typeof examSelect }>;

const examLabel = (e: { name: string; semester: number; admissionYear: number }) => `${e.name} · Sem ${e.semester} · ${e.admissionYear}`;

async function loadExam(db: Db, id: string): Promise<ExamRow> {
  const exam = await db.examination.findUnique({ where: { id }, select: examSelect });
  if (!exam) throw AppError.notFound("Examination not found");
  return exam;
}

function readStaged(rows: Prisma.JsonValue): StagedRow[] {
  return Array.isArray(rows) ? (rows as unknown as StagedRow[]) : [];
}

function readHeaders(headers: Prisma.JsonValue): string[] {
  return Array.isArray(headers) ? headers.map(String) : [];
}

/** Step 1: reads the file once and stages it. Nothing touches results until the import is committed. */
export async function stageMarksImport(actor: Actor, examinationId: string, fileName: string, buffer: Buffer): Promise<MarksImportStage> {
  const exam = await loadExam(prisma, examinationId);
  await authorizeAcademics(actor, "CREATE", "academics:write", { departmentId: exam.departmentId });
  if (buffer.byteLength > MARKS_IMPORT_LIMITS.maxBytes) {
    throw AppError.validation(`The file is larger than ${MARKS_IMPORT_LIMITS.maxBytes / 1024 / 1024} MB. Split it into smaller files.`);
  }
  const table = await parseTable(fileName, buffer);
  const fileHash = createHash("sha256").update(buffer).digest("hex");
  if (await prisma.marksImport.findFirst({ where: { examinationId, fileHash, status: "IMPORTED" }, select: { id: true } })) {
    throw AppError.conflict("This exact file has already been imported for this examination");
  }
  const staged: StagedRow[] = table.rows.map((c, i) => ({ n: table.rowNumbers[i], c }));
  const record = await prisma.marksImport.create({
    data: {
      examinationId,
      fileName: fileName.slice(0, 200),
      fileHash,
      headers: table.headers,
      rows: staged as unknown as Prisma.InputJsonValue,
      rowCount: staged.length,
      uploadedById: actor.userId,
      uploadedBy: actor.name ?? actor.email ?? actor.userId,
    },
    select: { id: true },
  });
  return {
    id: record.id,
    fileName,
    rowCount: staged.length,
    headers: table.headers,
    sample: table.rows.slice(0, 5),
    suggestedMapping: suggestMapping(table.headers),
  };
}

async function buildContext(db: Db, exam: ExamRow, headers: string[], staged: StagedRow[], mapping: ImportMapping, replaceDrafts: boolean): Promise<ValidationContext> {
  const refColumn = mapping.studentId ? headers.indexOf(mapping.studentId) : -1;
  const refs = new Set(refColumn >= 0 ? staged.map((r) => (r.c[refColumn] ?? "").trim()).filter(Boolean) : []);

  const [students, subjects, existing] = await Promise.all([
    db.studentProfile.findMany({
      where: { section: { programId: exam.programId }, admissionYear: exam.admissionYear, user: { profile: { departmentId: exam.departmentId } } },
      select: { userId: true, admissionNumber: true, user: { select: { profile: { select: { institutionalId: true } } } } },
      take: 5000,
    }),
    db.subject.findMany({
      where: { departmentId: exam.departmentId, semester: { lte: exam.semester }, isActive: true },
      select: { id: true, code: true },
    }),
    db.subjectResult.findMany({ where: { examinationId: exam.id }, select: { id: true, studentId: true, subjectId: true, publication: true } }),
  ]);

  const studentMap = new Map<string, string>();
  for (const s of students) {
    studentMap.set(s.admissionNumber.toLowerCase(), s.userId);
    const institutional = s.user.profile?.institutionalId;
    if (institutional) studentMap.set(institutional.toLowerCase(), s.userId);
  }

  const unknown = [...refs].filter((r) => !studentMap.has(r.toLowerCase()));
  const elsewhere = new Set<string>();
  if (unknown.length) {
    const [byInstitutional, byAdmission] = await Promise.all([
      db.userProfile.findMany({ where: { institutionalId: { in: unknown } }, select: { institutionalId: true } }),
      db.studentProfile.findMany({ where: { admissionNumber: { in: unknown } }, select: { admissionNumber: true } }),
    ]);
    for (const p of byInstitutional) if (p.institutionalId) elsewhere.add(p.institutionalId.toLowerCase());
    for (const p of byAdmission) elsewhere.add(p.admissionNumber.toLowerCase());
  }

  const referencedIds = [...new Set([...refs].flatMap((r) => studentMap.get(r.toLowerCase()) ?? []))];
  const passed = referencedIds.length
    ? await db.subjectResult.findMany({
        where: { studentId: { in: referencedIds }, outcome: "PASS", examinationId: { not: exam.id } },
        select: { studentId: true, subjectId: true },
      })
    : [];

  return {
    defaultMaxMarks: Number(exam.defaultMaxMarks.toString()),
    bands: exam.gradingScheme.bands.map(toBand),
    students: studentMap,
    elsewhere,
    subjects: new Map(subjects.map((s) => [s.code.toUpperCase(), { id: s.id }])),
    existing: new Map(existing.map((r) => [`${r.studentId}:${r.subjectId}`, { id: r.id, publication: r.publication }])),
    passedBefore: new Set(passed.map((p) => `${p.studentId}:${p.subjectId}`)),
    replaceDrafts,
  };
}

async function loadStaged(db: Db, importId: string) {
  const record = await db.marksImport.findUnique({ where: { id: importId } });
  if (!record) throw AppError.notFound("Import not found");
  return record;
}

/** Steps 2–4: validates the staged file against the chosen column mapping. Read-only. */
export async function previewMarksImport(actor: Actor, importId: string, mapping: ImportMapping, replaceDrafts = false): Promise<ImportValidation> {
  const record = await loadStaged(prisma, importId);
  const exam = await loadExam(prisma, record.examinationId);
  await authorizeAcademics(actor, "CREATE", "academics:write", { departmentId: exam.departmentId });
  if (record.status !== "STAGED") throw AppError.conflict("This file has already been imported");
  const headers = readHeaders(record.headers);
  const staged = readStaged(record.rows);
  const ctx = await buildContext(prisma, exam, headers, staged, mapping, replaceDrafts);
  return validateRows(headers, staged, mapping, ctx).validation;
}

export interface CommitOutcome {
  importId: string;
  imported: number;
  replacedDrafts: number;
  skipped: { invalid: number; duplicates: number; missingStudents: number; published: number };
}

/**
 * Step 5: imports the valid rows as draft results in one transaction. The staged file is claimed
 * first (STAGED → IMPORTED), so a double click or a replay can never import it twice.
 */
export async function commitMarksImport(actor: Actor, importId: string, mapping: ImportMapping, replaceDrafts = false): Promise<CommitOutcome> {
  const initial = await loadStaged(prisma, importId);
  const exam = await loadExam(prisma, initial.examinationId);
  await authorizeAcademics(actor, "CREATE", "academics:write", { departmentId: exam.departmentId });

  try {
    return await prisma.$transaction(
      async (tx) => {
        const claimed = await tx.marksImport.updateMany({ where: { id: importId, status: "STAGED" }, data: { status: "IMPORTED", importedAt: new Date(), mapping: mapping as Prisma.InputJsonValue } });
        if (claimed.count === 0) throw AppError.conflict("This file has already been imported");

        const headers = readHeaders(initial.headers);
        const staged = readStaged(initial.rows);
        const ctx = await buildContext(tx, exam, headers, staged, mapping, replaceDrafts);
        const { validation, accepted } = validateRows(headers, staged, mapping, ctx);
        if (validation.blocking.length) throw AppError.validation(validation.blocking[0], validation.blocking);
        if (accepted.length === 0) throw AppError.validation("No valid rows to import. Fix the file and upload it again.");

        const replacements = accepted.filter((a) => a.replaces);
        const fresh = accepted.filter((a) => !a.replaces);
        await writeResults(tx, actor, exam, importId, fresh, replacements);

        const skipped = {
          invalid: validation.invalid,
          duplicates: validation.duplicates,
          missingStudents: validation.missingStudents,
          published: validation.published,
        };
        const issues = validation.rows.filter((r) => r.status !== "valid").slice(0, 200).map((r) => ({ row: r.row, status: r.status, errors: r.errors }));
        await tx.marksImport.update({ where: { id: importId }, data: { importedCount: accepted.length, summary: { total: validation.total, imported: accepted.length, replacedDrafts: replacements.length, skipped, issues } } });
        await recordAudit(tx, {
          actor: auditActor(actor),
          action: "MARKS_IMPORTED",
          targetType: "EXAMINATION",
          targetId: exam.id,
          targetLabel: examLabel(exam),
          summary: `Imported ${accepted.length} draft result(s) from ${initial.fileName} (${validation.total} rows, ${validation.total - accepted.length} skipped)`,
          changes: { importId, file: initial.fileName, rows: validation.total, imported: accepted.length, replacedDrafts: replacements.length, skipped },
        });
        return { importId, imported: accepted.length, replacedDrafts: replacements.length, skipped };
      },
      { isolationLevel: "Serializable", timeout: 60_000, maxWait: 10_000 },
    );
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && (err.code === "P2034" || err.code === "P2002")) {
      throw AppError.conflict("The marks changed while importing. Preview the file again and retry.");
    }
    throw err;
  }
}

async function writeResults(tx: Prisma.TransactionClient, actor: Actor, exam: ExamRow, importId: string, fresh: AcceptedRow[], replacements: AcceptedRow[]) {
  const studentIds = [...new Set(fresh.map((a) => a.studentId))];
  const previous = studentIds.length
    ? await tx.subjectResult.findMany({ where: { studentId: { in: studentIds }, subjectId: { in: [...new Set(fresh.map((a) => a.subjectId))] } }, select: { studentId: true, subjectId: true, attemptNumber: true } })
    : [];
  const attempts = new Map<string, number>();
  for (const p of previous) {
    const key = `${p.studentId}:${p.subjectId}`;
    attempts.set(key, Math.max(attempts.get(key) ?? 0, p.attemptNumber));
  }

  await tx.subjectResult.createMany({
    data: fresh.map((a) => ({
      studentId: a.studentId,
      subjectId: a.subjectId,
      examinationId: exam.id,
      attemptNumber: (attempts.get(`${a.studentId}:${a.subjectId}`) ?? 0) + 1,
      marksObtained: a.marksObtained,
      maxMarks: a.maxMarks,
      grade: a.grade,
      gradePoints: a.gradePoints,
      outcome: a.outcome,
      publication: "DRAFT" as const,
      importId,
      source: "BULK_IMPORT" as const,
      createdById: actor.userId,
      updatedById: actor.userId,
    })),
  });

  for (const a of replacements) {
    await tx.subjectResult.update({
      where: { id: a.replaces as string },
      data: { marksObtained: a.marksObtained, maxMarks: a.maxMarks, grade: a.grade, gradePoints: a.gradePoints, outcome: a.outcome, importId, updatedById: actor.userId },
    });
  }

  // Imported subjects are allocated to the student for the examination's semester when not already.
  await tx.subjectAllocation.createMany({
    data: [...fresh, ...replacements].map((a) => ({ studentId: a.studentId, subjectId: a.subjectId, semester: exam.semester, academicYear: exam.academicYear, createdById: actor.userId })),
    skipDuplicates: true,
  });
}

export async function listMarksImports(actor: Actor, examinationId?: string): Promise<MarksImportSummary[]> {
  await authorizeAcademics(actor, "VIEW", "academics:write", {});
  const scope = departmentScope(actor, "academics:write");
  const rows = await prisma.marksImport.findMany({
    where: { ...(examinationId ? { examinationId } : {}), ...(scope ? { examination: { departmentId: { in: scope } } } : {}) },
    select: {
      id: true, fileName: true, examinationId: true, status: true, rowCount: true, importedCount: true, uploadedBy: true, uploadedAt: true, importedAt: true, summary: true,
      examination: { select: { name: true, semester: true, admissionYear: true } },
    },
    orderBy: { uploadedAt: "desc" },
    take: 100,
  });
  return rows.map((r) => {
    const summary = r.summary as { skipped?: MarksImportSummary["skipped"] } | null;
    return {
      id: r.id,
      fileName: r.fileName,
      examinationId: r.examinationId,
      examinationLabel: examLabel(r.examination),
      status: r.status,
      rowCount: r.rowCount,
      importedCount: r.importedCount,
      uploadedBy: r.uploadedBy,
      uploadedAt: r.uploadedAt,
      importedAt: r.importedAt,
      skipped: summary?.skipped ?? null,
    };
  });
}

const TEMPLATE_COLUMNS = [
  { key: "studentId", header: "Student ID", required: true, width: 20, description: "Institutional student ID or admission number", accepted: "Must belong to the examination's program (department, program and admission year)" },
  { key: "subjectCode", header: "Subject Code", required: true, width: 16, description: "Code of the subject", accepted: "Subject of the department, semester up to the examination's" },
  { key: "marksObtained", header: "Marks Obtained", required: true, width: 16, description: "Marks scored", accepted: "Number between 0 and the maximum marks" },
  { key: "maxMarks", header: "Maximum Marks", required: false, width: 16, description: "Maximum marks of the paper", accepted: "Positive number. Defaults to the examination's maximum marks" },
  { key: "grade", header: "Grade", required: false, width: 10, description: "Grade, when supplied by the university", accepted: "A grade from the grading scheme. Derived from marks when empty" },
  { key: "result", header: "Result", required: false, width: 12, description: "Result status, when supplied", accepted: "Pass or Fail. Must agree with the grade" },
];

/** Sample file for the selected examination, filled with real subject codes and a real student ID. */
export async function buildMarksTemplate(actor: Actor, examinationId: string, format: "xlsx" | "csv"): Promise<{ body: Buffer | string; contentType: string; fileName: string }> {
  const exam = await loadExam(prisma, examinationId);
  await authorizeAcademics(actor, "CREATE", "academics:write", { departmentId: exam.departmentId });
  const [subjects, student] = await Promise.all([
    prisma.subject.findMany({ where: { departmentId: exam.departmentId, semester: { lte: exam.semester }, isActive: true }, select: { code: true }, orderBy: { code: "asc" }, take: 200 }),
    prisma.studentProfile.findFirst({ where: { section: { programId: exam.programId }, admissionYear: exam.admissionYear, user: { profile: { departmentId: exam.departmentId } } }, select: { admissionNumber: true, user: { select: { profile: { select: { institutionalId: true } } } } } }),
  ]);
  const sampleStudent = student?.user.profile?.institutionalId ?? student?.admissionNumber ?? "STU-0001";
  const codes = subjects.map((s) => s.code);
  const examples = [
    { studentId: sampleStudent, subjectCode: codes[0] ?? "SUBJ101", marksObtained: 78, maxMarks: 100, grade: "", result: "" },
    { studentId: sampleStudent, subjectCode: codes[1] ?? "SUBJ102", marksObtained: 35, maxMarks: 100, grade: "", result: "" },
  ];
  const base = `marks-template-sem${exam.semester}`;
  if (format === "csv") {
    const header = TEMPLATE_COLUMNS.map((c) => c.header).join(",");
    const lines = examples.map((e) => TEMPLATE_COLUMNS.map((c) => String(e[c.key as keyof typeof e])).join(","));
    return { body: [header, ...lines].join("\n"), contentType: "text/csv; charset=utf-8", fileName: `${base}.csv` };
  }
  const body = await buildTemplate({
    columns: TEMPLATE_COLUMNS.map((c) => (c.key === "subjectCode" ? { ...c, list: { values: codes, strict: false } } : c)),
    examples,
    notes: [
      `Examination: ${examLabel(exam)} (${exam.academicYear}).`,
      "Delete the two grey example rows before uploading. Columns can be in any order; you map them in the next step.",
      "Uploaded marks stay as drafts until an authorised examination officer publishes them.",
    ],
  });
  return { body, contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", fileName: `${base}.xlsx` };
}
