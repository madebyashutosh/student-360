import { createHash } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import { buildTemplate } from "@/lib/import/workbook";
import type { Actor } from "@/lib/permissions/types";
import { parseTable } from "@/modules/academics";
import { recordAudit } from "@/modules/audit";
import type { ImportContext } from "./schemas";
import { auditActor, authorizeAttendance, authorizeSessionWrite } from "./scope";
import {
  ATTENDANCE_IMPORT_LIMITS,
  ATTENDANCE_STATUSES,
  IMPORT_COLUMNS,
  MAX_SLOT,
  isoDate,
  type AttendanceStatusValue,
  type ImportColumnKey,
  type ImportOutcome,
  type ImportPreview,
  type ImportRowReport,
} from "./shared";

const STATUS_BY_NAME = new Map<string, AttendanceStatusValue>(ATTENDANCE_STATUSES.map((s) => [s.toLowerCase(), s]));

/** Matches file headers to known columns by name, ignoring case, asterisks and spacing. */
function mapHeaders(headers: string[]): Partial<Record<ImportColumnKey, number>> {
  const mapping: Partial<Record<ImportColumnKey, number>> = {};
  const taken = new Set<number>();
  for (const col of IMPORT_COLUMNS) {
    const hints: readonly string[] = col.hints;
    const norm = headers.map((h) => h.toLowerCase().replace(/\s+/g, " ").trim());
    const index = norm.findIndex((h, i) => !taken.has(i) && hints.includes(h));
    if (index >= 0) {
      mapping[col.key] = index;
      taken.add(index);
    }
  }
  return mapping;
}

const parseDate = (value: string): string | null => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value ? null : value;
};

interface AcceptedSession {
  key: string;
  subjectId: string;
  departmentId: string;
  date: string;
  slot: number;
  marks: { studentId: string; status: AttendanceStatusValue }[];
}

interface Validated {
  preview: ImportPreview;
  sessions: AcceptedSession[];
  fileHash: string;
  ctx: ImportContext;
}

async function validate(actor: Actor, ctx: ImportContext, fileName: string, buffer: Buffer): Promise<Validated> {
  await authorizeAttendance(actor, "CREATE", "attendance:write", {});
  const fileHash = createHash("sha256").update(buffer).digest("hex");
  const table = await parseTable(fileName, buffer, ATTENDANCE_IMPORT_LIMITS);
  const mapping = mapHeaders(table.headers);
  const blocking = IMPORT_COLUMNS.filter((c) => c.required && mapping[c.key] === undefined).map((c) => `The file has no "${c.header}" column`);

  const [batch, division] = await Promise.all([
    prisma.batch.findUnique({ where: { id: ctx.batchId }, select: { departmentId: true, isActive: true, name: true } }),
    prisma.division.findUnique({ where: { id: ctx.divisionId }, select: { batchId: true, isActive: true, name: true } }),
  ]);
  if (!batch) blocking.push("Batch not found");
  else if (!batch.isActive) blocking.push("This batch is inactive and cannot receive new attendance");
  if (!division || division.batchId !== ctx.batchId) blocking.push("The division does not belong to the selected batch");
  else if (!division.isActive) blocking.push("This division is inactive and cannot receive new attendance");

  const empty = (): Validated => ({
    preview: { fileName, fileHash, total: table.rows.length, valid: 0, invalid: 0, duplicates: 0, newSessions: 0, blocking, rows: [] },
    sessions: [],
    fileHash,
    ctx,
  });
  if (blocking.length || !batch) return empty();

  const [subjects, students] = await Promise.all([
    prisma.subject.findMany({
      where: {
        isActive: true,
        offerings: {
          some: {
            status: "ACTIVE",
            departmentId: batch.departmentId,
            semester: ctx.semester,
            AND: [
              { OR: [{ batchId: null }, { batchId: ctx.batchId }] },
              { OR: [{ divisionId: null }, { divisionId: ctx.divisionId }] },
              { OR: [{ academicYear: null }, { academicYear: ctx.academicYear }] },
            ],
          },
        },
      },
      select: { id: true, code: true },
    }),
    prisma.studentProfile.findMany({
      where: { divisionId: ctx.divisionId, academicStatus: "ACTIVE" },
      select: { userId: true, admissionNumber: true, user: { select: { profile: { select: { institutionalId: true } } } }, allocations: { where: { semester: ctx.semester }, select: { subjectId: true } } },
    }),
  ]);
  const subjectByCode = new Map(subjects.map((s) => [s.code.toLowerCase(), s]));
  const studentById = new Map<string, (typeof students)[number]>();
  for (const s of students) {
    const inst = s.user.profile?.institutionalId;
    if (inst) studentById.set(inst.toLowerCase(), s);
    studentById.set(s.admissionNumber.toLowerCase(), s);
  }

  const rows: ImportRowReport[] = [];
  const parsed: { report: ImportRowReport; sessionKey: string | null; subjectId?: string; studentUserId?: string; status?: AttendanceStatusValue; date?: string; slot?: number }[] = [];
  const seen = new Set<string>();
  const allowedSubject = new Map<string, string | null>();
  const today = Date.now() + 24 * 60 * 60 * 1000;

  const get = (cells: string[], key: ImportColumnKey) => (mapping[key] === undefined ? "" : (cells[mapping[key] as number] ?? "").trim());

  for (let i = 0; i < table.rows.length; i += 1) {
    const cells = table.rows[i];
    const raw = Object.fromEntries(table.headers.map((h, c) => [h, cells[c] ?? ""]));
    const studentCell = get(cells, "studentId");
    const subjectCell = get(cells, "subjectCode");
    const dateCell = get(cells, "date");
    const errors: string[] = [];
    const report: ImportRowReport = { row: table.rowNumbers[i], studentId: studentCell, subjectCode: subjectCell, date: dateCell, status: "valid", errors, cells: raw };

    const student = studentById.get(studentCell.toLowerCase());
    if (!studentCell) errors.push("Student ID is empty");
    else if (!student) errors.push(`Student "${studentCell}" is not an active student of ${batch.name} ${division?.name ?? ""}`.trim());

    const subject = subjectByCode.get(subjectCell.toLowerCase());
    if (!subjectCell) errors.push("Subject Code is empty");
    else if (!subject) errors.push(`Subject "${subjectCell}" is not offered to ${batch.name} ${division?.name ?? ""} in semester ${ctx.semester} for ${ctx.academicYear}`);
    else if (student && !student.allocations.some((a) => a.subjectId === subject.id)) errors.push(`${student.user.profile?.institutionalId ?? studentCell} is not allocated ${subject.code} for semester ${ctx.semester}`);

    const date = parseDate(dateCell);
    if (!dateCell) errors.push("Date is empty");
    else if (!date) errors.push(`"${dateCell}" is not a valid date. Use YYYY-MM-DD`);
    else if (new Date(`${date}T00:00:00Z`).getTime() > today) errors.push("Date is in the future");

    const status = STATUS_BY_NAME.get(get(cells, "status").toLowerCase());
    if (!get(cells, "status")) errors.push("Status is empty");
    else if (!status) errors.push(`"${get(cells, "status")}" is not a valid status. Use Present, Late, Absent or Excused`);

    const slotCell = get(cells, "slot");
    const slot = slotCell === "" ? 1 : Number(slotCell);
    if (!Number.isInteger(slot) || slot < 1 || slot > MAX_SLOT) errors.push(`Session No must be a whole number from 1 to ${MAX_SLOT}`);

    if (subject && !allowedSubject.has(subject.id)) {
      try {
        await authorizeSessionWrite(actor, "CREATE", { subjectId: subject.id, departmentId: batch.departmentId, divisionId: ctx.divisionId, academicYear: ctx.academicYear });
        allowedSubject.set(subject.id, null);
      } catch (err) {
        allowedSubject.set(subject.id, err instanceof AppError ? err.message : "Not permitted");
      }
    }
    const denied = subject ? allowedSubject.get(subject.id) : null;
    if (denied) errors.push(denied === "Forbidden" ? `You may not record attendance for ${subject?.code}` : denied);

    let sessionKey: string | null = null;
    if (!errors.length && student && subject && date && status) {
      const key = `${student.userId}:${subject.id}:${date}:${slot}`;
      if (seen.has(key)) {
        report.status = "duplicate";
        errors.push("This student, subject, date and session number already appear earlier in the file");
      } else {
        seen.add(key);
        sessionKey = `${subject.id}:${date}:${slot}`;
      }
    }
    if (errors.length && report.status === "valid") report.status = "invalid";
    parsed.push({ report, sessionKey, subjectId: subject?.id, studentUserId: student?.userId, status, date: date ?? undefined, slot });
    rows.push(report);
  }

  // Sessions that already exist are never touched by an import.
  const keys = [...new Set(parsed.flatMap((p) => (p.sessionKey ? [p.sessionKey] : [])))];
  const existing = keys.length
    ? await prisma.attendanceSession.findMany({
        where: { divisionId: ctx.divisionId, OR: keys.map((k) => { const [subjectId, date, slot] = k.split(":"); return { subjectId, sessionDate: new Date(`${date}T00:00:00.000Z`), slot: Number(slot) }; }) },
        select: { subjectId: true, sessionDate: true, slot: true },
      })
    : [];
  const existingKeys = new Set(existing.map((e) => `${e.subjectId}:${isoDate(e.sessionDate)}:${e.slot}`));
  for (const p of parsed) {
    if (p.sessionKey && existingKeys.has(p.sessionKey)) {
      p.report.status = "duplicate";
      p.report.errors.push("A session already exists for this subject, division, date and session number. Open it under Mark attendance, or correct it there.");
      p.sessionKey = null;
    }
  }

  // A session is imported whole: every student on its roster needs a valid row.
  const bySession = new Map<string, typeof parsed>();
  for (const p of parsed) if (p.sessionKey) bySession.set(p.sessionKey, [...(bySession.get(p.sessionKey) ?? []), p]);
  const sessions: AcceptedSession[] = [];
  for (const [key, group] of bySession) {
    const subjectId = group[0].subjectId as string;
    const roster = students.filter((s) => s.allocations.some((a) => a.subjectId === subjectId)).map((s) => s.userId);
    const covered = new Set(group.map((g) => g.studentUserId));
    const missing = roster.filter((id) => !covered.has(id));
    const sessionRows = rows.filter((r) => parsed.find((p) => p.report === r)?.sessionKey === key);
    const wholeFileRowsForSession = parsed.filter((p) => p.report.status === "invalid" && p.subjectId === subjectId && p.date === group[0].date && p.slot === group[0].slot);
    if (missing.length || wholeFileRowsForSession.length) {
      const reason = missing.length
        ? `This session is incomplete: ${missing.length} student(s) on the roster have no row. A session is imported only when every student is listed.`
        : "This session is not imported because other rows of the same session are invalid.";
      for (const r of sessionRows) {
        r.status = "invalid";
        r.errors.push(reason);
      }
      continue;
    }
    sessions.push({
      key,
      subjectId,
      departmentId: batch.departmentId,
      date: group[0].date as string,
      slot: group[0].slot as number,
      marks: group.map((g) => ({ studentId: g.studentUserId as string, status: g.status as AttendanceStatusValue })),
    });
  }

  const count = (s: ImportRowReport["status"]) => rows.filter((r) => r.status === s).length;
  return {
    preview: { fileName, fileHash, total: rows.length, valid: count("valid"), invalid: count("invalid"), duplicates: count("duplicate"), newSessions: sessions.length, blocking, rows },
    sessions,
    fileHash,
    ctx,
  };
}

/** Reads and checks the file against the chosen context. Nothing is saved. */
export async function previewAttendanceImport(actor: Actor, ctx: ImportContext, fileName: string, buffer: Buffer): Promise<ImportPreview> {
  return (await validate(actor, ctx, fileName, buffer)).preview;
}

/**
 * Saves every complete, valid session in one transaction. Invalid and duplicate rows are reported,
 * never saved and never silently dropped. The file is validated again, so the preview cannot go stale.
 */
export async function commitAttendanceImport(actor: Actor, ctx: ImportContext, fileName: string, buffer: Buffer): Promise<ImportOutcome> {
  const v = await validate(actor, ctx, fileName, buffer);
  if (v.preview.blocking.length) throw AppError.validation(v.preview.blocking[0]);
  if (v.sessions.length === 0) throw AppError.validation("Nothing can be imported. Fix the reported rows or choose another file.");
  const [batch] = await Promise.all([prisma.batch.findUnique({ where: { id: ctx.batchId }, select: { name: true } })]);
  try {
    await prisma.$transaction(
      async (tx) => {
        const now = new Date();
        for (const s of v.sessions) {
          const session = await tx.attendanceSession.create({
            data: {
              subjectId: s.subjectId,
              batchId: ctx.batchId,
              divisionId: ctx.divisionId,
              semester: ctx.semester,
              academicYear: ctx.academicYear,
              sessionDate: new Date(`${s.date}T00:00:00.000Z`),
              slot: s.slot,
              status: "SUBMITTED",
              createdById: actor.userId,
              submittedAt: now,
              submittedById: actor.userId,
            },
          });
          await tx.attendanceRecord.createMany({ data: s.marks.map((m) => ({ sessionId: session.id, studentId: m.studentId, status: m.status, markedById: actor.userId })) });
        }
        await recordAudit(tx, {
          actor: auditActor(actor),
          action: "ATTENDANCE_IMPORTED",
          targetType: "ATTENDANCE",
          targetLabel: fileName,
          summary: `Imported attendance from ${fileName}: ${v.sessions.length} session(s) for ${batch?.name ?? "batch"}`,
          changes: { fileName, fileHash: v.fileHash, ...ctx, sessions: v.sessions.length, rowsImported: v.preview.valid, invalid: v.preview.invalid, duplicates: v.preview.duplicates },
        });
      },
      { timeout: 60_000 },
    );
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw AppError.conflict("Another user recorded one of these sessions while you were importing. Preview the file again.");
    }
    throw err;
  }
  return { imported: v.preview.valid, skipped: v.preview.invalid + v.preview.duplicates, sessionsCreated: v.sessions.length, sessionsSubmitted: v.sessions.length, preview: v.preview };
}

const TEMPLATE_EXAMPLES = [
  { studentId: "STU-0001", subjectCode: "SUBJ101", date: isoDate(new Date()), status: "Present", slot: 1 },
  { studentId: "STU-0002", subjectCode: "SUBJ101", date: isoDate(new Date()), status: "Absent", slot: 1 },
];

/** Sample file. The two example rows must be replaced with real student IDs and subject codes. */
export async function buildAttendanceTemplate(actor: Actor, format: "xlsx" | "csv"): Promise<{ body: Buffer | string; contentType: string; fileName: string }> {
  await authorizeAttendance(actor, "CREATE", "attendance:write", {});
  const columns = IMPORT_COLUMNS.map((c) => ({ key: c.key, header: c.header, required: c.required }));
  if (format === "csv") {
    const header = columns.map((c) => c.header).join(",");
    const lines = TEMPLATE_EXAMPLES.map((e) => columns.map((c) => String(e[c.key])).join(","));
    return { body: [header, ...lines].join("\n"), contentType: "text/csv; charset=utf-8", fileName: "attendance-template.csv" };
  }
  const body = await buildTemplate({
    columns: [
      { key: "studentId", header: "Student ID", required: true, width: 18, description: "Institutional student ID (or admission number) of a student in the chosen division.", accepted: "Text. Must match a student exactly." },
      { key: "subjectCode", header: "Subject Code", required: true, width: 16, description: "Code of an active subject of the department for the chosen semester.", accepted: "Text, for example CS301." },
      { key: "date", header: "Date", required: true, width: 14, description: "The day the class was held.", accepted: "YYYY-MM-DD, for example 2026-08-17. Not in the future." },
      { key: "status", header: "Status", required: true, width: 12, description: "Attendance status of the student.", accepted: "Present, Late, Absent or Excused.", list: { values: ["Present", "Late", "Absent", "Excused"], strict: true } },
      { key: "slot", header: "Session No", required: false, width: 12, description: "Which session of that subject on that day. Leave empty for 1.", accepted: `Whole number from 1 to ${MAX_SLOT}.` },
    ],
    examples: TEMPLATE_EXAMPLES,
    notes: [
      "Delete the two grey example rows before uploading.",
      "Choose the academic year, semester, batch and division on the import screen; they are not columns.",
      "Every student allocated the subject in the division must appear once per session. Incomplete sessions are not imported.",
      "Sessions that already exist are never changed by an import. Use a correction instead.",
    ],
  });
  return { body, contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", fileName: "attendance-template.xlsx" };
}
