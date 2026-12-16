import { createHash } from "node:crypto";
import ExcelJS from "exceljs";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { recordAudit } from "@/modules/audit/record";
import { programYear } from "@/modules/institution/shared";
import { loadCalendarRow, lockSchedule, type CalendarRow, type Db } from "./data";
import { minutesToTime, timeToMinutes } from "./engine";
import type { WeeklyCellInput } from "./schemas";
import { auditActor, authorizeDepartmentWrite } from "./scope";
import { applySectionWeekly, validateSectionWeekly } from "./section-weekly";
import { SLOT_PATTERNS, WEEKDAY_LABELS, type CalendarImportPreview, type ImportCell, type ImportIssue } from "./shared";

export const CALENDAR_IMPORT_LIMITS = { maxBytes: 1024 * 1024, maxRows: 200 } as const;
/** A preview can be committed for this long; after that the file must be uploaded again. */
const PREVIEW_TTL_MS = 24 * 60 * 60 * 1000;
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

type Pattern = (typeof SLOT_PATTERNS)[number];

export interface ParsedSlot { row: number; number: number; label: string | null; kind: "LECTURE" | "BREAK" | "LUNCH"; start: string; end: string }
export interface ParsedCell { row: number; slotNumber: number; weekday: number; pattern: Pattern }
export interface ParsedWorkbook {
  /** The section the coordinator chose when uploading; the workbook must be for exactly this section. Set by the server. */
  contextSectionId?: string;
  section: { academicYear: string | null; semester: number | null; program: string | null; admissionYear: number | null; section: string | null };
  slots: ParsedSlot[];
  weekly: ParsedCell[];
  issues: ImportIssue[];
}

// Reading cells ----------------------------------------------------------------------------------

function text(value: ExcelJS.CellValue | undefined): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {
    if ("richText" in value) return value.richText.map((r) => r.text).join("").trim();
    if ("result" in value) return text(value.result as ExcelJS.CellValue);
    if ("text" in value) return String(value.text).trim();
    return "";
  }
  return String(value).trim();
}

const norm = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

/** HH:mm from a typed time, an Excel time (fraction of a day or a date) or text such as "9:00". */
export function parseClock(value: ExcelJS.CellValue | undefined): string | null {
  let minutes: number | null = null;
  if (value instanceof Date) minutes = value.getUTCHours() * 60 + value.getUTCMinutes();
  else if (typeof value === "number") minutes = value >= 0 && value < 1 ? Math.round(value * 1440) : null;
  else {
    const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(text(value));
    if (m && Number(m[1]) < 24 && Number(m[2]) < 60) minutes = Number(m[1]) * 60 + Number(m[2]);
  }
  return minutes === null || minutes < 0 || minutes >= 1440 ? null : minutesToTime(minutes);
}

const WEEKDAY_BY_NAME: Record<string, number> = { sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tue: 2, tues: 2, wednesday: 3, wed: 3, thursday: 4, thu: 4, thur: 4, thurs: 4, friday: 5, fri: 5, saturday: 6, sat: 6 };

function sheetOf(wb: ExcelJS.Workbook, name: string): ExcelJS.Worksheet | undefined {
  return wb.worksheets.find((s) => norm(s.name) === norm(name));
}

function wholeNumber(value: ExcelJS.CellValue | undefined): number | null {
  const raw = typeof value === "number" ? value : /^\d+$/.test(text(value)) ? Number(text(value)) : NaN;
  return Number.isInteger(raw) ? raw : null;
}

/** Reads the three sheets. Never touches the database; every problem is reported with its sheet and row. */
export async function parseCalendarWorkbook(buffer: Buffer): Promise<ParsedWorkbook> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer as unknown as ArrayBuffer); // exceljs types predate Node's generic Buffer
  } catch {
    throw AppError.validation("This file could not be read. Use the downloaded template and save it as .xlsx.");
  }
  const issues: ImportIssue[] = [];
  const error = (sheet: ImportIssue["sheet"], message: string, scope: ImportIssue["scope"], row?: number) => issues.push({ severity: "ERROR", sheet, row, message, scope });
  const warn = (sheet: ImportIssue["sheet"], message: string, scope: ImportIssue["scope"], row?: number) => issues.push({ severity: "WARNING", sheet, row, message, scope });
  const out: ParsedWorkbook = { section: { academicYear: null, semester: null, program: null, admissionYear: null, section: null }, slots: [], weekly: [], issues };

  // Section ----------------------------------------------------------------------------------
  const sectionSheet = sheetOf(wb, "Section");
  if (!sectionSheet) error("Section", 'The workbook has no "Section" sheet.', "IDENTITY");
  else {
    sectionSheet.eachRow((row, rowNumber) => {
      if (rowNumber > CALENDAR_IMPORT_LIMITS.maxRows) return;
      const key = norm(text(row.getCell(1).value));
      const value = text(row.getCell(2).value);
      if (!value) return;
      if (key === "academicyear") out.section.academicYear = value;
      else if (key === "semester") out.section.semester = wholeNumber(row.getCell(2).value) ?? (/\d+/.test(value) ? Number(/\d+/.exec(value)![0]) : null);
      else if (key === "program" || key === "programme") out.section.program = value;
      else if (key === "admissionyear") out.section.admissionYear = wholeNumber(row.getCell(2).value);
      else if (key === "section" || key === "sectionname") out.section.section = value;
    });
    const s = out.section;
    for (const [label, present] of [["Academic year", s.academicYear], ["Semester", s.semester], ["Program", s.program], ["Admission year", s.admissionYear], ["Section", s.section]] as const) {
      if (present === null) error("Section", `"${label}" is missing or not valid on the Section sheet.`, "IDENTITY");
    }
  }

  // Slots ------------------------------------------------------------------------------------
  const slotSheet = sheetOf(wb, "Slots");
  const seenSlots = new Set<number>();
  if (!slotSheet) error("Slots", 'The workbook has no "Slots" sheet.', "SLOTS");
  else {
    let columns: Record<"slot" | "label" | "start" | "end" | "type", number> | null = null;
    slotSheet.eachRow((row, rowNumber) => {
      if (rowNumber > CALENDAR_IMPORT_LIMITS.maxRows) return;
      if (!columns) {
        const found: Partial<Record<"slot" | "label" | "start" | "end" | "type", number>> = {};
        row.eachCell((cell, col) => {
          const h = norm(text(cell.value));
          if (h === "slot" || h === "slotno" || h === "number") found.slot = col;
          else if (h === "label" || h === "name") found.label = col;
          else if (h === "start" || h === "starttime") found.start = col;
          else if (h === "end" || h === "endtime") found.end = col;
          else if (h === "type" || h === "kind") found.type = col;
        });
        if (found.slot && found.start && found.end) columns = { slot: found.slot, label: found.label ?? 0, start: found.start, end: found.end, type: found.type ?? 0 };
        return;
      }
      const cols: Record<"slot" | "label" | "start" | "end" | "type", number> = columns;
      const raw = row.getCell(cols.slot).value;
      if (!text(raw) && !text(row.getCell(cols.start).value)) return;
      const number = wholeNumber(raw);
      if (number === null || number < 1 || number > 20) return error("Slots", `Slot number "${text(raw)}" must be a whole number from 1 to 20.`, "SLOTS", rowNumber);
      if (seenSlots.has(number)) return error("Slots", `Slot ${number} is listed more than once.`, "SLOTS", rowNumber);
      seenSlots.add(number);
      const start = parseClock(row.getCell(cols.start).value);
      const end = parseClock(row.getCell(cols.end).value);
      if (!start) return error("Slots", `Slot ${number}: the start time "${text(row.getCell(cols.start).value)}" is not a valid time (use HH:mm).`, "SLOTS", rowNumber);
      if (!end) return error("Slots", `Slot ${number}: the end time "${text(row.getCell(cols.end).value)}" is not a valid time (use HH:mm).`, "SLOTS", rowNumber);
      if (timeToMinutes(end) <= timeToMinutes(start)) return error("Slots", `Slot ${number}: the end time must be after the start time.`, "SLOTS", rowNumber);
      const rawKind = cols.type ? text(row.getCell(cols.type).value).toUpperCase() : "";
      const kind = rawKind === "" ? "LECTURE" : rawKind === "LECTURE" || rawKind === "BREAK" || rawKind === "LUNCH" ? rawKind : null;
      if (!kind) return error("Slots", `Slot ${number}: the type "${rawKind}" must be LECTURE, BREAK or LUNCH.`, "SLOTS", rowNumber);
      out.slots.push({ row: rowNumber, number, label: cols.label ? text(row.getCell(cols.label).value) || null : null, kind, start, end });
    });
    if (!columns) error("Slots", 'The "Slots" sheet needs a header row with Slot, Start and End columns.', "SLOTS");
    else if (out.slots.length === 0 && issues.every((i) => i.sheet !== "Slots")) error("Slots", "The Slots sheet lists no slots.", "SLOTS");
  }

  // Weekly -----------------------------------------------------------------------------------
  const weeklySheet = sheetOf(wb, "Weekly");
  const seenRows = new Set<number>();
  if (!weeklySheet) error("Weekly", 'The workbook has no "Weekly" sheet.', "CELLS");
  else {
    const dayColumns = new Map<number, number>();
    let headerRow = 0;
    weeklySheet.eachRow((row, rowNumber) => {
      if (rowNumber > CALENDAR_IMPORT_LIMITS.maxRows) return;
      if (!headerRow) {
        row.eachCell((cell, col) => {
          const day = WEEKDAY_BY_NAME[norm(text(cell.value))];
          if (day !== undefined) dayColumns.set(col, day);
        });
        if (dayColumns.size > 0) headerRow = rowNumber;
        return;
      }
      const raw = row.getCell(1).value;
      if (!text(raw)) return;
      const slotNumber = wholeNumber(raw);
      if (slotNumber === null) return error("Weekly", `The slot "${text(raw)}" in the first column must be a slot number.`, "CELLS", rowNumber);
      if (seenRows.has(slotNumber)) return error("Weekly", `Slot ${slotNumber} appears on more than one row.`, "CELLS", rowNumber);
      seenRows.add(slotNumber);
      for (const [col, weekday] of dayColumns) {
        const value = text(row.getCell(col).value).toUpperCase();
        if (!value) continue;
        if (!(SLOT_PATTERNS as readonly string[]).includes(value)) {
          error("Weekly", `${WEEKDAY_LABELS[weekday]}, slot ${slotNumber}: "${value}" is not valid. Use THEORY, PRACTICAL, ANY or leave it blank.`, "CELLS", rowNumber);
          continue;
        }
        out.weekly.push({ row: rowNumber, slotNumber, weekday, pattern: value as Pattern });
      }
    });
    if (!headerRow) error("Weekly", 'The "Weekly" sheet needs a header row with weekday names (Monday to Saturday).', "CELLS");
    else if (out.weekly.length === 0 && issues.every((i) => i.sheet !== "Weekly")) warn("Weekly", "No slot is marked on any day, so the section would have no lectures.", "CELLS");
  }
  return out;
}

// Reconciling with the calendar ----------------------------------------------------------------

type SectionRow = { id: string; name: string; admissionYear: number; isActive: boolean; program: { code: string; name: string; departmentId: string } };

async function identifySection(db: Db, calendar: CalendarRow, parsed: ParsedWorkbook): Promise<SectionRow | null> {
  const s = parsed.section;
  if (!s.section || s.admissionYear === null || !s.program) return null;
  const rows = await db.section.findMany({
    where: { admissionYear: s.admissionYear, program: { departmentId: calendar.departmentId } },
    select: { id: true, name: true, admissionYear: true, isActive: true, program: { select: { code: true, name: true, departmentId: true } } },
  });
  const wanted = norm(s.program);
  return rows.find((r) => norm(r.name) === norm(s.section as string) && (norm(r.program.code) === wanted || norm(r.program.name) === wanted)) ?? null;
}

/** Checks a parsed workbook against the calendar: which section it is for, whether its slots match the grid, and the cells. */
async function reconcile(db: Db, calendar: CalendarRow, parsed: ParsedWorkbook, contextSectionId?: string): Promise<{ section: SectionRow | null; issues: ImportIssue[]; cells: ImportCell[]; slots: CalendarImportPreview["slots"] }> {
  const issues = [...parsed.issues];
  const error = (sheet: ImportIssue["sheet"], message: string, scope: ImportIssue["scope"], row?: number) => issues.push({ severity: "ERROR", sheet, row, message, scope });
  const warn = (sheet: ImportIssue["sheet"], message: string, scope: ImportIssue["scope"], row?: number) => issues.push({ severity: "WARNING", sheet, row, message, scope });

  const s = parsed.section;
  if (s.academicYear !== null && norm(s.academicYear) !== norm(calendar.academicYear)) error("Section", `The file is for ${s.academicYear} but this calendar is for ${calendar.academicYear}.`, "IDENTITY");
  if (s.semester !== null && s.semester !== calendar.semester) error("Section", `The file is for semester ${s.semester} but this calendar is for semester ${calendar.semester}.`, "IDENTITY");
  const section = await identifySection(db, calendar, parsed);
  if (!section && s.section && s.program && s.admissionYear !== null) {
    error("Section", `No section "${s.section}" of program "${s.program}" admitted in ${s.admissionYear} exists in this department.`, "IDENTITY");
  }
  if (section && contextSectionId && section.id !== contextSectionId) {
    error("Section", `The file is for Section ${section.name} (${programYear(section.program.code, section.admissionYear)}), not the section you selected.`, "IDENTITY");
  }
  if (section && !section.isActive) error("Section", `Section ${section.name} is inactive.`, "IDENTITY");

  const slots: CalendarImportPreview["slots"] = [];
  for (const slot of parsed.slots) {
    const known = calendar.slots.find((c) => c.number === slot.number);
    const matches = !!known && minutesToTime(known.startMinutes) === slot.start && minutesToTime(known.endMinutes) === slot.end && known.kind === slot.kind;
    slots.push({ number: slot.number, start: slot.start, end: slot.end, matchesCalendar: matches });
    if (!known) error("Slots", `Slot ${slot.number} (${slot.start}–${slot.end}) is not in the calendar's slot grid. Add it in the calendar editor first; a section cannot define its own slot times.`, "SLOTS", slot.row);
    else if (!matches) error("Slots", `Slot ${slot.number} is ${slot.start}–${slot.end} (${slot.kind.toLowerCase()}) in the file but ${minutesToTime(known.startMinutes)}–${minutesToTime(known.endMinutes)} (${known.kind.toLowerCase()}) in the calendar. Change the file or edit the calendar's slot.`, "SLOTS", slot.row);
  }

  const inFile = new Set(parsed.slots.map((x) => x.number));
  const cells: ImportCell[] = [];
  for (const cell of parsed.weekly) {
    const known = calendar.slots.find((c) => c.number === cell.slotNumber);
    if (!known) {
      error("Weekly", `${WEEKDAY_LABELS[cell.weekday]}, slot ${cell.slotNumber}: the slot is not defined in the calendar.`, "CELLS", cell.row);
      continue;
    }
    if (!inFile.has(cell.slotNumber)) warn("Weekly", `Slot ${cell.slotNumber} is used on the Weekly sheet but missing from the Slots sheet; the calendar's slot is assumed.`, "CELLS", cell.row);
    cells.push({ weekday: cell.weekday, slotNumber: cell.slotNumber, pattern: cell.pattern });
  }
  return { section, issues, cells, slots };
}

const fileIssues = (issues: ImportIssue[]) => issues.filter((i) => i.severity === "ERROR" && i.scope !== "CELLS");

/** Section, cells and warnings the shared validation finds for a set of cells, as import issues. */
async function checkCells(db: Db, calendar: CalendarRow, section: SectionRow, cells: WeeklyCellInput[]): Promise<ImportIssue[]> {
  const check = await validateSectionWeekly(db, calendar, section, "CUSTOM", cells);
  return [
    ...check.errors.map((message): ImportIssue => ({ severity: "ERROR", sheet: "Weekly", message, scope: "CELLS" })),
    ...check.warnings.map((message): ImportIssue => ({ severity: "WARNING", sheet: "Weekly", message, scope: "CELLS" })),
  ];
}

// Preview / validate / commit ----------------------------------------------------------------

export async function previewCalendarImport(actor: Actor, calendarId: string, ctx: { sectionId?: string }, fileName: string, buffer: Buffer): Promise<CalendarImportPreview> {
  const head = await prisma.semesterCalendar.findUnique({ where: { id: calendarId }, select: { departmentId: true } });
  if (!head) throw AppError.notFound("Semester calendar not found");
  await authorizeDepartmentWrite(actor, "EDIT", head.departmentId);
  if (!/\.xlsx$/i.test(fileName)) throw AppError.validation("Upload an Excel (.xlsx) file");
  if (buffer.length === 0) throw AppError.validation("The file is empty");
  if (buffer.length > CALENDAR_IMPORT_LIMITS.maxBytes) throw AppError.validation(`The file is larger than ${CALENDAR_IMPORT_LIMITS.maxBytes / 1024 / 1024} MB`);

  const calendar = await loadCalendarRow(prisma, calendarId);
  const parsed: ParsedWorkbook = { ...(await parseCalendarWorkbook(buffer)), contextSectionId: ctx.sectionId };
  const result = await reconcile(prisma, calendar, parsed, ctx.sectionId);
  const issues = [...result.issues];
  if (result.section && !fileIssues(issues).length) issues.push(...(await checkCells(prisma, calendar, result.section, result.cells)));

  const saved = await prisma.calendarImport.create({
    data: {
      calendarId,
      sectionId: result.section?.id ?? null,
      fileName: fileName.slice(0, 200),
      sha256: createHash("sha256").update(buffer).digest("hex"),
      parsed: parsed as unknown as Prisma.InputJsonValue,
      issues: issues as unknown as Prisma.InputJsonValue,
      createdById: actor.userId,
    },
  });
  return {
    importId: saved.id,
    fileName: saved.fileName,
    sectionId: result.section?.id ?? null,
    sectionLabel: result.section ? `Section ${result.section.name} · ${programYear(result.section.program.code, result.section.admissionYear)}` : null,
    declared: parsed.section,
    slots: result.slots,
    cells: result.cells,
    issues,
    canCommit: !!result.section && !issues.some((i) => i.severity === "ERROR"),
  };
}

async function loadPreview(db: Db, calendarId: string, importId: string) {
  const row = await db.calendarImport.findUnique({ where: { id: importId } });
  if (!row || row.calendarId !== calendarId) throw AppError.notFound("Import not found");
  return row;
}

/** Re-checks corrected cells of a preview without saving anything. */
export async function validateImportCells(actor: Actor, calendarId: string, importId: string, cells: WeeklyCellInput[]): Promise<{ issues: ImportIssue[]; canCommit: boolean }> {
  const calendar = await loadCalendarRow(prisma, calendarId);
  await authorizeDepartmentWrite(actor, "EDIT", calendar.departmentId);
  const row = await loadPreview(prisma, calendarId, importId);
  const parsed = row.parsed as unknown as ParsedWorkbook;
  const result = await reconcile(prisma, calendar, parsed, parsed.contextSectionId);
  const issues = fileIssues(result.issues);
  if (result.section) issues.push(...(await checkCells(prisma, calendar, result.section, cells)));
  return { issues, canCommit: !!result.section && !issues.some((i) => i.severity === "ERROR") };
}

/**
 * Applies a previewed import. The workbook is read again from what the server stored, the section and slots are checked
 * against the calendar as it is now, and the cells (the file's, or the coordinator's corrections) go through the same
 * validation, impact check and audit as a manual save. Anything wrong aborts the transaction: nothing is changed.
 */
export async function commitCalendarImport(actor: Actor, calendarId: string, importId: string, input: { cells?: WeeklyCellInput[]; acknowledgeImpact: boolean }): Promise<{ importId: string; sectionId: string; cells: number }> {
  const head = await prisma.semesterCalendar.findUnique({ where: { id: calendarId }, select: { departmentId: true } });
  if (!head) throw AppError.notFound("Semester calendar not found");
  await authorizeDepartmentWrite(actor, "EDIT", head.departmentId);

  return prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    const row = await loadPreview(tx, calendarId, importId);
    if (row.status !== "PREVIEW") throw AppError.conflict("This import has already been applied or discarded");
    if (Date.now() - row.createdAt.getTime() > PREVIEW_TTL_MS) throw AppError.conflict("This preview has expired. Upload the file again.");
    const calendar = await loadCalendarRow(tx, calendarId);
    const parsed = row.parsed as unknown as ParsedWorkbook;
    const result = await reconcile(tx, calendar, parsed, parsed.contextSectionId);
    if (!result.section) throw AppError.validation("The file could not be matched to a section", { issues: fileIssues(result.issues) });
    const blocking = fileIssues(result.issues);
    if (blocking.length) throw AppError.validation(blocking[0].message, { issues: blocking });
    const stored = result.issues.filter((i) => i.severity === "ERROR");
    if (!input.cells && stored.length) throw AppError.validation(stored[0].message, { issues: stored });

    const cells = input.cells ?? result.cells;
    await applySectionWeekly(tx, actor, calendarId, result.section.id, { mode: "CUSTOM", cells, acknowledgeImpact: input.acknowledgeImpact }, "IMPORT");
    await tx.calendarImport.update({ where: { id: importId }, data: { status: "COMMITTED", committedAt: new Date(), sectionId: result.section.id } });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "SCHEDULE_CALENDAR_IMPORTED",
      targetType: "SCHEDULE",
      targetId: calendarId,
      targetLabel: `${row.fileName}`,
      summary: `Imported the weekly calendar of Section ${result.section.name} from ${row.fileName}`,
      changes: { departmentId: calendar.departmentId, importId, sectionId: result.section.id, sha256: row.sha256, cells: cells.length, corrected: !!input.cells },
    });
    return { importId, sectionId: result.section.id, cells: cells.length };
  });
}

// Template ------------------------------------------------------------------------------------

/** A workbook in the expected layout, filled with the calendar's slots and the section's current pattern. */
export async function buildCalendarImportTemplate(actor: Actor, calendarId: string, sectionId?: string): Promise<{ body: Buffer; contentType: string; fileName: string }> {
  const calendar = await loadCalendarRow(prisma, calendarId);
  await authorizeDepartmentWrite(actor, "VIEW", calendar.departmentId);
  const section = sectionId
    ? await prisma.section.findFirst({ where: { id: sectionId, program: { departmentId: calendar.departmentId } }, select: { name: true, admissionYear: true, program: { select: { code: true } } } })
    : null;
  if (sectionId && !section) throw AppError.validation("The section does not belong to this calendar's department");

  const wb = new ExcelJS.Workbook();
  const bold = { bold: true };
  const notes = wb.addWorksheet("Instructions");
  notes.columns = [{ width: 110 }];
  for (const line of [
    "Section calendar import",
    "Fill the Section sheet, keep the Slots sheet in line with the calendar and mark each slot of the Weekly sheet THEORY, PRACTICAL or ANY. Leave a cell blank when the section has no class then.",
    "Slot times come from the calendar. A section chooses which slots it uses, but cannot define slot times of its own: if a time here differs from the calendar, the import stops and tells you which slot to correct.",
    "Academic year and semester must match the calendar you are importing into.",
    "Nothing is saved until you review the preview and confirm.",
  ]) notes.addRow([line]);
  notes.getRow(1).font = bold;

  const sheet = wb.addWorksheet("Section");
  sheet.columns = [{ width: 20 }, { width: 28 }];
  sheet.addRows([
    ["Academic year", calendar.academicYear],
    ["Semester", calendar.semester],
    ["Program", section?.program.code ?? ""],
    ["Admission year", section?.admissionYear ?? ""],
    ["Section", section?.name ?? ""],
  ]);
  sheet.getColumn(1).font = bold;

  const slots = wb.addWorksheet("Slots");
  slots.columns = [{ header: "Slot", width: 8 }, { header: "Label", width: 18 }, { header: "Start", width: 10 }, { header: "End", width: 10 }, { header: "Type", width: 12 }];
  slots.getRow(1).font = bold;
  for (const s of calendar.slots) slots.addRow([s.number, s.label ?? "", minutesToTime(s.startMinutes), minutesToTime(s.endMinutes), s.kind]);

  const weekly = wb.addWorksheet("Weekly");
  const days = [1, 2, 3, 4, 5, 6];
  weekly.columns = [{ header: "Slot", width: 8 }, ...days.map((d) => ({ header: WEEKDAY_LABELS[d], width: 13 }))];
  weekly.getRow(1).font = bold;
  const own = sectionId ? calendar.sectionWeekly.filter((w) => w.sectionId === sectionId) : [];
  const custom = !!sectionId && calendar.sections.some((a) => a.sectionId === sectionId && a.weeklyMode === "CUSTOM");
  const cells = custom ? own : calendar.weekly;
  for (const s of calendar.slots.filter((x) => x.kind === "LECTURE")) {
    weekly.addRow([s.number, ...days.map((d) => cells.find((c) => c.slotId === s.id && c.weekday === d)?.pattern ?? "")]);
  }
  for (let r = 2; r <= weekly.rowCount; r++) {
    for (let c = 2; c <= days.length + 1; c++) weekly.getCell(r, c).dataValidation = { type: "list", allowBlank: true, formulae: ['"THEORY,PRACTICAL,ANY"'] };
  }

  const body = Buffer.from(await wb.xlsx.writeBuffer());
  return { body, contentType: XLSX, fileName: `section-calendar-${calendar.academicYear}-sem${calendar.semester}.xlsx` };
}
