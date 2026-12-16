import { randomUUID } from "node:crypto";
import ExcelJS from "exceljs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { ensureRegistry } from "@/modules/access";
import { createSubject, subjectSchema } from "@/modules/academics";
import { assignFaculty } from "@/modules/attendance";
import {
  buildCalendarImportTemplate,
  calendarSchema,
  commitCalendarImport,
  completeLecture,
  createExtraClass,
  createPlan,
  generateDraft,
  getCalendar,
  getSectionWeekly,
  listLectures,
  parseCalendarWorkbook,
  planSchema,
  previewCalendarImport,
  publishDraft,
  saveCalendar,
  saveSectionDates,
  saveSectionWeekly,
  setCalendarStatus,
  validateImportCells,
} from "@/modules/academic-operations";
import { addDays, weekStart } from "@/modules/academic-operations/engine";
import { todayIso } from "@/modules/academic-operations/shared";

const configured = !!process.env.DATABASE_URL && !!process.env.STORAGE_ENDPOINT;
const tag = `sc-${randomUUID().slice(0, 8)}`;
const email = (n: string) => `${tag}.${n}@example.edu`;
const YEAR = "2030-31";

async function makeActor(name: string, role: Actor["roles"][number], departmentIds: string[] = []) {
  const user = await prisma.user.create({ data: { id: randomUUID(), name, email: email(name), emailVerified: true } });
  await prisma.userRole.create({ data: { userId: user.id, role } });
  await prisma.userProfile.create({ data: { userId: user.id, status: "ACTIVE", departmentId: departmentIds[0] } });
  return { userId: user.id, name, email: user.email, roles: [role], departmentIds } satisfies Actor;
}

interface Book { section?: Record<string, unknown>; slots?: unknown[][]; weekly?: unknown[][] }
async function workbook(book: Book = {}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const section = wb.addWorksheet("Section");
  for (const [k, v] of Object.entries({ "Academic year": YEAR, Semester: 1, Program: `${tag}-P`, "Admission year": 2024, Section: "B", ...book.section })) section.addRow([k, v]);
  const slots = wb.addWorksheet("Slots");
  slots.addRow(["Slot", "Label", "Start", "End", "Type"]);
  for (const row of book.slots ?? [[1, "", "09:00", "10:00", "LECTURE"], [2, "", "10:00", "11:00", "LECTURE"], [3, "", "11:00", "11:15", "BREAK"], [4, "", "11:15", "12:00", "LECTURE"]]) slots.addRow(row);
  const weekly = wb.addWorksheet("Weekly");
  weekly.addRow(["Slot", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]);
  for (const row of book.weekly ?? [[1, "THEORY", "ANY", "THEORY", "", "ANY", ""], [2, "", "PRACTICAL", "", "PRACTICAL", "", ""], [4, "", "", "ANY", "", "", ""]]) weekly.addRow(row);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

describe.skipIf(!configured)("section calendars (database)", () => {
  let admin: Actor;
  let coordinator: Actor;
  let otherCoordinator: Actor;
  let faculty: Actor;
  let deptA: string;
  let deptB: string;
  let calendarId: string;
  let sectionA: string;
  let sectionB: string;
  let sectionOther: string;
  let subjectId: string;
  let slotIds: Record<number, string> = {};
  const start = addDays(weekStart(todayIso()), 7);
  const end = addDays(start, 27);

  const calendarInput = (over: Record<string, unknown> = {}) =>
    calendarSchema.parse({
      departmentId: deptA,
      academicYear: YEAR,
      semester: 1,
      startDate: start,
      endDate: end,
      workingDays: [1, 2, 3, 4, 5],
      lectureMinutes: 60,
      slots: [
        { number: 1, kind: "LECTURE", start: "09:00", end: "10:00" },
        { number: 2, kind: "LECTURE", start: "10:00", end: "11:00" },
        { number: 3, kind: "BREAK", start: "11:00", end: "11:15" },
        { number: 4, kind: "LECTURE", start: "11:15", end: "12:00" },
      ],
      weekly: [1, 2, 3, 4, 5].flatMap((weekday) => [1, 2].map((slotNumber) => ({ weekday, slotNumber, pattern: "ANY" }))),
      holidays: [],
      ...over,
    });
  const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
  const lectures = async (section = sectionA) => (await listLectures(admin, { calendarId, section })).filter((l) => l.kind === "BASELINE").sort((a, b) => a.date.localeCompare(b.date));
  const keys = (d: { entries: { plannedSessionId: string; date: string; slotId: string }[] }) => d.entries.map((e) => `${e.plannedSessionId}|${e.date}|${e.slotId}`).sort();
  const weeklyRows = (sectionId: string) => prisma.sectionWeeklySlot.count({ where: { calendarId, sectionId } });
  const modeOf = async (sectionId: string) => (await prisma.sectionCalendarAssignment.findUnique({ where: { calendarId_sectionId: { calendarId, sectionId } } }))?.weeklyMode ?? "INHERIT";
  const cells = (rows: [number, number, "ANY" | "THEORY" | "PRACTICAL"][]) => rows.map(([weekday, slotNumber, pattern]) => ({ weekday, slotNumber, pattern }));
  const custom = (rows: [number, number, "ANY" | "THEORY" | "PRACTICAL"][], acknowledgeImpact = false) => ({ mode: "CUSTOM" as const, cells: cells(rows), acknowledgeImpact });

  beforeAll(async () => {
    await ensureRegistry();
    deptA = (await prisma.department.create({ data: { name: `${tag} A`, code: `${tag}-A` } })).id;
    deptB = (await prisma.department.create({ data: { name: `${tag} B`, code: `${tag}-B` } })).id;
    const programA = (await prisma.program.create({ data: { departmentId: deptA, code: `${tag}-P`, name: `${tag} Program` } })).id;
    const programB = (await prisma.program.create({ data: { departmentId: deptB, code: `${tag}-Q`, name: `${tag} Other` } })).id;
    sectionA = (await prisma.section.create({ data: { programId: programA, name: "A", admissionYear: 2024 } })).id;
    sectionB = (await prisma.section.create({ data: { programId: programA, name: "B", admissionYear: 2024 } })).id;
    sectionOther = (await prisma.section.create({ data: { programId: programB, name: "Z", admissionYear: 2024 } })).id;
    await prisma.semester.create({ data: { departmentId: deptA, number: 1, name: "Semester 1" } });
    admin = await makeActor("admin", "ADMINISTRATOR");
    coordinator = await makeActor("coord", "ACADEMIC_COORDINATOR", [deptA]);
    otherCoordinator = await makeActor("coord2", "ACADEMIC_COORDINATOR", [deptB]);
    faculty = await makeActor("faculty", "FACULTY", [deptA]);
    subjectId = (await createSubject(admin, subjectSchema.parse({ departmentId: deptA, code: `${tag}-CS1`, name: "Algorithms", credits: 4, semester: 1 }))).id;
    await assignFaculty(admin, { facultyId: faculty.userId, subjectId, sectionId: sectionA, academicYear: YEAR });
    await assignFaculty(admin, { facultyId: faculty.userId, subjectId, sectionId: sectionB, academicYear: YEAR });
    const saved = await saveCalendar(coordinator, calendarInput({ sectionIds: [sectionA, sectionB] }));
    calendarId = saved.id;
    slotIds = Object.fromEntries(saved.slots.map((s) => [s.number, s.id]));
    await createPlan(coordinator, planSchema.parse({ subjectId, sectionId: sectionA, academicYear: YEAR, semester: 1, facultyId: faculty.userId, sessions: Array.from({ length: 6 }, (_, i) => ({ type: "THEORY", topic: `Topic ${i + 1}` })) }));
  });

  afterAll(async () => {
    const dept = { department: { code: { startsWith: tag } } };
    await prisma.lectureSession.deleteMany({ where: { subject: dept } });
    await prisma.timetableGeneration.deleteMany({ where: { calendar: dept } });
    await prisma.subjectLecturePlan.deleteMany({ where: { subject: dept } });
    await prisma.semesterCalendar.deleteMany({ where: dept });
    await prisma.facultySubjectAssignment.deleteMany({ where: { subject: dept } });
    await prisma.subjectOffering.deleteMany({ where: { subject: dept } });
    await prisma.lecturePlanVersion.deleteMany({ where: { subject: dept } });
    await prisma.subject.deleteMany({ where: dept });
    await prisma.user.deleteMany({ where: { email: { startsWith: `${tag}.` } } });
    await prisma.auditLog.deleteMany({ where: { OR: [{ actorLabel: { startsWith: `${tag}.` } }, { targetLabel: { contains: tag } }] } });
    await prisma.section.deleteMany({ where: { program: dept } });
    await prisma.program.deleteMany({ where: dept });
    await prisma.semester.deleteMany({ where: dept });
    await prisma.department.deleteMany({ where: { code: { startsWith: tag } } });
  });

  it("starts ACTIVE, keeps sections on the inherited pattern and warns about slots that do not match the lecture length", async () => {
    const view = await getCalendar(coordinator, calendarId);
    expect(view.status).toBe("ACTIVE");
    expect(view.warnings).toEqual(["Slot 4 is 45 minutes long, but the lecture duration is 60 minutes."]);
    expect(await modeOf(sectionA)).toBe("INHERIT");
    const weekly = await getSectionWeekly(coordinator, calendarId, sectionA);
    expect(weekly).toMatchObject({ mode: "INHERIT", cells: [], required: { theory: 6, practical: 0 } });
    expect(weekly.defaultCells).toHaveLength(10);
    expect(weekly.capacity.total).toBe(40); // 20 weekdays x 2 slots
  });

  it("rejects an invalid section weekly calendar without saving anything", async () => {
    const attempt = (body: ReturnType<typeof custom>, section = sectionA, who = coordinator) => saveSectionWeekly(who, calendarId, section, body);
    await expect(attempt(custom([]))).rejects.toMatchObject({ status: 400, message: expect.stringMatching(/at least one slot/) });
    await expect(attempt(custom([[1, 9, "ANY"]]))).rejects.toMatchObject({ status: 400, message: expect.stringMatching(/slot 9 does not exist/) });
    await expect(attempt(custom([[1, 3, "ANY"]]))).rejects.toMatchObject({ status: 400, message: expect.stringMatching(/not a lecture slot/) });
    await expect(attempt(custom([[6, 1, "ANY"]]))).rejects.toMatchObject({ status: 400, message: expect.stringMatching(/not a working day/) });
    await expect(attempt(custom([[1, 1, "ANY"], [1, 1, "THEORY"]]))).rejects.toMatchObject({ status: 400, message: expect.stringMatching(/more than once/) });
    await expect(attempt(custom([[1, 1, "ANY"]]), sectionOther)).rejects.toMatchObject({ status: 400, message: expect.stringMatching(/department/) });
    await expect(attempt(custom([[1, 1, "ANY"]]), sectionA, faculty)).rejects.toMatchObject({ status: 403 });
    await expect(attempt(custom([[1, 1, "ANY"]]), sectionA, otherCoordinator)).rejects.toMatchObject({ status: 403 });
    expect(await weeklyRows(sectionA)).toBe(0);
    expect(await modeOf(sectionA)).toBe("INHERIT");
  });

  it("honours a custom weekly calendar in capacity and generation, and an inheriting section behaves exactly as before", async () => {
    const baseline = await generateDraft(coordinator, { calendarId });
    expect(baseline.entries).toHaveLength(6);

    const saved = await saveSectionWeekly(coordinator, calendarId, sectionA, custom([[1, 1, "THEORY"], [3, 1, "THEORY"], [5, 4, "ANY"]]));
    expect(saved).toMatchObject({ mode: "CUSTOM", capacity: { theory: 8, practical: 0, any: 4, total: 12 } });
    expect(saved.cells.map((c) => `${c.weekday}|${c.slotNumber}|${c.pattern}`).sort()).toEqual(["1|1|THEORY", "3|1|THEORY", "5|4|ANY"]);
    expect(await weeklyRows(sectionA)).toBe(3);

    const own = await generateDraft(coordinator, { calendarId });
    expect(own.entries).toHaveLength(6);
    for (const e of own.entries) {
      const allowed = (weekdayOf(e.date) === 1 || weekdayOf(e.date) === 3) && e.slotId === slotIds[1] ? true : weekdayOf(e.date) === 5 && e.slotId === slotIds[4];
      expect(allowed).toBe(true);
    }
    expect(keys(own)).not.toEqual(keys(baseline));

    await saveSectionWeekly(coordinator, calendarId, sectionA, { mode: "INHERIT", cells: [], acknowledgeImpact: false });
    expect(await weeklyRows(sectionA)).toBe(0);
    expect(await modeOf(sectionA)).toBe("INHERIT");
    const back = await generateDraft(coordinator, { calendarId });
    expect(keys(back)).toEqual(keys(baseline));
    expect(await prisma.auditLog.count({ where: { action: "SCHEDULE_SECTION_WEEKLY_SAVED", targetId: calendarId } })).toBe(2);
  });

  it("requires acknowledgement before a calendar change affects scheduled lectures, and never moves them", async () => {
    const draft = await generateDraft(coordinator, { calendarId });
    expect((await publishDraft(coordinator, draft.id)).published).toBe(6);
    const [first, second, third] = await lectures();
    const snapshot = async () => (await lectures()).map((l) => `${l.id}|${l.date}|${l.slotId}|${l.status}`);
    const before = await snapshot();

    // A holiday on a lecture date.
    const holiday = { name: "College fest", kind: "HOLIDAY", startDate: first.date, endDate: first.date };
    const blocked = await saveCalendar(coordinator, calendarInput({ holidays: [holiday] })).catch((e: unknown) => e);
    expect(blocked).toMatchObject({ status: 409, details: { impact: { scheduled: 1, byKind: { HOLIDAY: 1 } } } });
    expect((await getCalendar(coordinator, calendarId)).holidays).toHaveLength(0);
    expect(await snapshot()).toEqual(before);
    const saved = await saveCalendar(coordinator, calendarInput({ holidays: [holiday], acknowledgeImpact: true }));
    expect(saved.holidays).toHaveLength(1);
    expect(await snapshot()).toEqual(before); // acknowledged, yet nothing was moved or cancelled
    await saveCalendar(coordinator, calendarInput()); // removing the holiday affects nothing

    // A weekly pattern that no longer has the lecture's weekday.
    const without = calendarInput({ weekly: [1, 2, 3, 4, 5].filter((d) => d !== weekdayOf(second.date)).flatMap((weekday) => [1, 2].map((slotNumber) => ({ weekday, slotNumber, pattern: "ANY" }))) });
    await expect(saveCalendar(coordinator, without)).rejects.toMatchObject({ status: 409, details: { impact: { byKind: { PATTERN: expect.any(Number) } } } });
    expect((await getCalendar(coordinator, calendarId)).weekly).toHaveLength(10);

    // Completed lectures are information only: they never need acknowledgement and are never moved.
    await completeLecture(faculty, third.id, { actualDate: todayIso(), actualTopic: "Topic" });
    const completedDay = { name: "Declared holiday", kind: "HOLIDAY", startDate: third.date, endDate: third.date };
    expect((await saveCalendar(coordinator, calendarInput({ holidays: [completedDay] }))).holidays).toHaveLength(1);
    expect((await lectures()).find((l) => l.id === third.id)).toMatchObject({ status: "COMPLETED", date: third.date });
    await saveCalendar(coordinator, calendarInput());

    // A section's own pattern that excludes where its lectures are.
    const fridayOnly = custom([[5, 2, "THEORY"]]);
    const impact = await saveSectionWeekly(coordinator, calendarId, sectionA, fridayOnly).catch((e: unknown) => e);
    expect(impact).toMatchObject({ status: 409, details: { impact: { byKind: { PATTERN: expect.any(Number) } } } });
    expect(await modeOf(sectionA)).toBe("INHERIT");
    expect(await weeklyRows(sectionA)).toBe(0);
    await saveSectionWeekly(coordinator, calendarId, sectionA, { ...fridayOnly, acknowledgeImpact: true });
    expect(await modeOf(sectionA)).toBe("CUSTOM");
    expect((await lectures()).map((l) => `${l.id}|${l.date}|${l.slotId}`)).toEqual(before.map((b) => b.split("|").slice(0, 3).join("|")));

    // Slots in use by a section's calendar cannot be removed or turned into breaks.
    const slotsWithout2 = calendarInput().slots.filter((s) => s.number !== 2);
    await expect(saveCalendar(coordinator, calendarInput({ slots: slotsWithout2, weekly: [] }))).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/section weekly calendars/) });
    const slotsBreak = calendarInput().slots.map((s) => (s.number === 2 ? { ...s, kind: "BREAK" as const } : s));
    await expect(saveCalendar(coordinator, calendarInput({ slots: slotsBreak, weekly: [] }))).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/section weekly calendars/) });
    expect((await getCalendar(coordinator, calendarId)).slots).toHaveLength(4);

    await saveSectionWeekly(coordinator, calendarId, sectionA, { mode: "INHERIT", cells: [], acknowledgeImpact: true });
    expect(await weeklyRows(sectionA)).toBe(0);
  });

  it("teaches a special working day with the pattern of the weekday it follows", async () => {
    const saturday = addDays(start, 5);
    const day = { name: "Make-up Saturday", kind: "SPECIAL_WORKING", startDate: saturday, endDate: saturday, followsWeekday: 1 };
    const saved = await saveCalendar(coordinator, calendarInput({ holidays: [day] }));
    expect(saved.holidays[0]).toMatchObject({ kind: "SPECIAL_WORKING", followsWeekday: 1, startDate: saturday });

    const extra = { subjectId, sectionId: sectionB, academicYear: YEAR, type: "THEORY" as const, topic: "Make-up", facultyId: faculty.userId, slotId: slotIds[1], reason: "Make-up day" };
    expect((await createExtraClass(coordinator, { ...extra, date: saturday })).date).toBe(saturday);
    await expect(createExtraClass(coordinator, { ...extra, date: addDays(saturday, 7) })).rejects.toMatchObject({ status: 409 }); // an ordinary Saturday
    await expect(createExtraClass(coordinator, { ...extra, date: saturday, slotId: slotIds[4] })).rejects.toMatchObject({ status: 409 }); // not in Monday's pattern

    // Removing the special day while a lecture sits on it needs acknowledgement.
    await expect(saveCalendar(coordinator, calendarInput())).rejects.toMatchObject({ status: 409, details: { impact: { scheduled: 1 } } });
    expect((await getCalendar(coordinator, calendarId)).holidays).toHaveLength(1);
    await saveCalendar(coordinator, calendarInput({ acknowledgeImpact: true }));
    await prisma.lectureSession.deleteMany({ where: { calendarId, kind: "EXTRA" } });
  });

  it("imports a section calendar from Excel and applies it only after revalidation", async () => {
    const preview = await previewCalendarImport(coordinator, calendarId, { sectionId: sectionB }, "section-b.xlsx", await workbook());
    expect(preview).toMatchObject({ sectionId: sectionB, canCommit: true, declared: { academicYear: YEAR, semester: 1, section: "B", admissionYear: 2024 } });
    expect(preview.issues.filter((i) => i.severity === "ERROR")).toEqual([]);
    expect(preview.slots.every((s) => s.matchesCalendar)).toBe(true);
    expect(preview.cells).toHaveLength(7);
    expect(await weeklyRows(sectionB)).toBe(0); // a preview saves no calendar data

    await expect(commitCalendarImport(faculty, calendarId, preview.importId, { acknowledgeImpact: false })).rejects.toMatchObject({ status: 403 });
    expect(await commitCalendarImport(coordinator, calendarId, preview.importId, { acknowledgeImpact: false })).toMatchObject({ sectionId: sectionB, cells: 7 });
    expect(await modeOf(sectionB)).toBe("CUSTOM");
    expect(await weeklyRows(sectionB)).toBe(7);
    expect((await prisma.calendarImport.findUniqueOrThrow({ where: { id: preview.importId } })).status).toBe("COMMITTED");
    expect(await prisma.auditLog.count({ where: { action: "SCHEDULE_CALENDAR_IMPORTED", targetId: calendarId } })).toBe(1);
    await expect(commitCalendarImport(coordinator, calendarId, preview.importId, { acknowledgeImpact: false })).rejects.toMatchObject({ status: 409 });
    // The section now uses slot 4, which the department pattern does not.
    expect((await getSectionWeekly(coordinator, calendarId, sectionB)).cells.some((c) => c.slotNumber === 4)).toBe(true);
  });

  it("flags a wrong section, year, semester or slot time, and a refused import changes nothing", async () => {
    const rows = await weeklyRows(sectionB);
    const cases: [string, Book, RegExp][] = [
      ["wrong section", { section: { Section: "A" } }, /not the section you selected/],
      ["unknown section", { section: { Section: "QQ" } }, /No section "QQ"/],
      ["wrong year", { section: { "Academic year": "2029-30" } }, /2029-30 but this calendar is for 2030-31/],
      ["wrong semester", { section: { Semester: 2 } }, /semester 2 but this calendar is for semester 1/],
      ["different slot time", { slots: [[1, "", "09:00", "10:00", "LECTURE"], [2, "", "10:30", "11:30", "LECTURE"]] }, /Slot 2 is 10:30–11:30.*in the calendar/],
      ["slot not in the calendar", { slots: [[1, "", "09:00", "10:00", "LECTURE"], [7, "", "15:00", "16:00", "LECTURE"]] }, /Slot 7.*not in the calendar's slot grid/],
      ["unreadable time", { slots: [[1, "", "nine", "10:00", "LECTURE"]] }, /not a valid time/],
    ];
    for (const [label, book, message] of cases) {
      const preview = await previewCalendarImport(coordinator, calendarId, { sectionId: sectionB }, "bad.xlsx", await workbook(book));
      expect(preview.canCommit, label).toBe(false);
      expect(preview.issues.some((i) => i.severity === "ERROR" && message.test(i.message)), `${label}: ${preview.issues.map((i) => i.message).join(" | ")}`).toBe(true);
      await expect(commitCalendarImport(coordinator, calendarId, preview.importId, { acknowledgeImpact: false }), label).rejects.toMatchObject({ status: 400 });
      // Even corrected cells cannot rescue a file whose section or slots are wrong.
      await expect(commitCalendarImport(coordinator, calendarId, preview.importId, { cells: cells([[1, 1, "ANY"]]), acknowledgeImpact: false }), label).rejects.toMatchObject({ status: 400 });
      expect((await prisma.calendarImport.findUniqueOrThrow({ where: { id: preview.importId } })).status).toBe("PREVIEW");
    }
    expect(await weeklyRows(sectionB)).toBe(rows);
  });

  it("shows row-level cell errors, accepts corrections, and never trusts submitted cells", async () => {
    const bad = await previewCalendarImport(coordinator, calendarId, { sectionId: sectionB }, "cells.xlsx", await workbook({ weekly: [[1, "THEORY", "MAYBE", "", "", "", ""], [2, "ANY", "", "", "", "", ""], [2, "ANY", "", "", "", "", ""]] }));
    expect(bad.canCommit).toBe(false);
    expect(bad.issues.filter((i) => i.severity === "ERROR" && i.sheet === "Weekly").map((i) => i.row)).toEqual(expect.arrayContaining([2, 4]));
    expect(bad.issues.find((i) => i.row === 2)?.message).toMatch(/"MAYBE" is not valid/);
    const rows = await weeklyRows(sectionB);
    await expect(commitCalendarImport(coordinator, calendarId, bad.importId, { acknowledgeImpact: false })).rejects.toMatchObject({ status: 400 });

    const corrected = cells([[1, 1, "THEORY"], [2, 1, "ANY"], [4, 2, "PRACTICAL"]]);
    expect(await validateImportCells(coordinator, calendarId, bad.importId, corrected)).toMatchObject({ canCommit: true });
    // What the browser sends is revalidated: unknown slots, break slots and duplicates are refused and nothing is saved.
    for (const forged of [cells([[1, 99, "ANY"]]), cells([[1, 3, "ANY"]]), cells([[6, 1, "ANY"]]), cells([[1, 1, "ANY"], [1, 1, "ANY"]]), []]) {
      expect((await validateImportCells(coordinator, calendarId, bad.importId, forged)).canCommit).toBe(false);
      await expect(commitCalendarImport(coordinator, calendarId, bad.importId, { cells: forged, acknowledgeImpact: false })).rejects.toMatchObject({ status: 400 });
    }
    expect(await weeklyRows(sectionB)).toBe(rows);
    expect((await prisma.calendarImport.findUniqueOrThrow({ where: { id: bad.importId } })).status).toBe("PREVIEW");

    await commitCalendarImport(coordinator, calendarId, bad.importId, { cells: corrected, acknowledgeImpact: false });
    expect(await weeklyRows(sectionB)).toBe(3);
    expect((await getSectionWeekly(coordinator, calendarId, sectionB)).cells.map((c) => `${c.weekday}|${c.slotNumber}|${c.pattern}`).sort()).toEqual(["1|1|THEORY", "2|1|ANY", "4|2|PRACTICAL"]);
  });

  it("applies an import that affects scheduled lectures only when the impact is acknowledged", async () => {
    const before = (await lectures()).map((l) => `${l.id}|${l.date}|${l.slotId}`);
    const file = await workbook({ section: { Section: "A" }, weekly: [[1, "", "", "", "", "THEORY", ""]] });
    const preview = await previewCalendarImport(coordinator, calendarId, { sectionId: sectionA }, "section-a.xlsx", file);
    expect(preview).toMatchObject({ sectionId: sectionA, canCommit: true });
    await expect(commitCalendarImport(coordinator, calendarId, preview.importId, { acknowledgeImpact: false })).rejects.toMatchObject({ status: 409, details: { impact: { scheduled: expect.any(Number) } } });
    expect((await prisma.calendarImport.findUniqueOrThrow({ where: { id: preview.importId } })).status).toBe("PREVIEW");
    expect(await modeOf(sectionA)).toBe("INHERIT");
    await commitCalendarImport(coordinator, calendarId, preview.importId, { acknowledgeImpact: true });
    expect(await modeOf(sectionA)).toBe("CUSTOM");
    expect((await lectures()).map((l) => `${l.id}|${l.date}|${l.slotId}`)).toEqual(before);
    await saveSectionWeekly(coordinator, calendarId, sectionA, { mode: "INHERIT", cells: [], acknowledgeImpact: true });
  });

  it("refuses uploads that are not a valid workbook, from the wrong people, or too old to apply", async () => {
    await expect(previewCalendarImport(coordinator, calendarId, {}, "notes.txt", Buffer.from("x"))).rejects.toMatchObject({ status: 400 });
    await expect(previewCalendarImport(coordinator, calendarId, {}, "broken.xlsx", Buffer.from("not a workbook"))).rejects.toMatchObject({ status: 400 });
    await expect(previewCalendarImport(coordinator, calendarId, {}, "empty.xlsx", Buffer.alloc(0))).rejects.toMatchObject({ status: 400 });
    const file = await workbook();
    await expect(previewCalendarImport(faculty, calendarId, {}, "b.xlsx", file)).rejects.toMatchObject({ status: 403 });
    await expect(previewCalendarImport(otherCoordinator, calendarId, {}, "b.xlsx", file)).rejects.toMatchObject({ status: 403 });

    const stale = await previewCalendarImport(coordinator, calendarId, { sectionId: sectionB }, "b.xlsx", file);
    await prisma.calendarImport.update({ where: { id: stale.importId }, data: { createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000) } });
    await expect(commitCalendarImport(coordinator, calendarId, stale.importId, { acknowledgeImpact: false })).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/expired/) });
  });

  it("downloads a template that reads back cleanly as a section's import file", async () => {
    await expect(buildCalendarImportTemplate(faculty, calendarId, sectionB)).rejects.toMatchObject({ status: 403 });
    await expect(buildCalendarImportTemplate(coordinator, calendarId, sectionOther)).rejects.toMatchObject({ status: 400 });
    const template = await buildCalendarImportTemplate(coordinator, calendarId, sectionB);
    expect(template.fileName).toMatch(/\.xlsx$/);
    const parsed = await parseCalendarWorkbook(template.body);
    expect(parsed.issues.filter((i) => i.severity === "ERROR")).toEqual([]);
    expect(parsed.section).toMatchObject({ academicYear: YEAR, semester: 1, section: "B", admissionYear: 2024 });
    expect(parsed.slots).toHaveLength(4);
    const preview = await previewCalendarImport(coordinator, calendarId, { sectionId: sectionB }, template.fileName, template.body);
    expect(preview.canCommit).toBe(true);
  });

  it("enforces calendar status on the server: drafts cannot generate or publish, locked calendars only change for an administrator", async () => {
    await expect(setCalendarStatus(otherCoordinator, calendarId, "DRAFT")).rejects.toMatchObject({ status: 403 });
    await expect(setCalendarStatus(faculty, calendarId, "DRAFT")).rejects.toMatchObject({ status: 403 });
    await expect(setCalendarStatus(coordinator, calendarId, "ACTIVE")).rejects.toMatchObject({ status: 400 }); // no change

    await setCalendarStatus(coordinator, calendarId, "DRAFT");
    await expect(generateDraft(coordinator, { calendarId })).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/draft/) });
    await setCalendarStatus(coordinator, calendarId, "ACTIVE");
    const draft = await generateDraft(coordinator, { calendarId });
    await setCalendarStatus(coordinator, calendarId, "DRAFT");
    await expect(publishDraft(coordinator, draft.id)).rejects.toMatchObject({ status: 409 });
    await setCalendarStatus(coordinator, calendarId, "ACTIVE");

    await setCalendarStatus(coordinator, calendarId, "LOCKED");
    await expect(saveCalendar(coordinator, calendarInput())).rejects.toMatchObject({ status: 403, message: expect.stringMatching(/locked/) });
    await expect(saveSectionWeekly(coordinator, calendarId, sectionA, custom([[1, 1, "ANY"]]))).rejects.toMatchObject({ status: 403 });
    await expect(saveSectionDates(coordinator, calendarId, { sectionIds: [sectionA], startDate: null, endDate: null, acknowledgeImpact: false })).rejects.toMatchObject({ status: 403 });
    const file = await previewCalendarImport(coordinator, calendarId, { sectionId: sectionB }, "b.xlsx", await workbook());
    await expect(commitCalendarImport(coordinator, calendarId, file.importId, { acknowledgeImpact: false })).rejects.toMatchObject({ status: 403 });
    await expect(setCalendarStatus(coordinator, calendarId, "ACTIVE")).rejects.toMatchObject({ status: 403 });
    expect(await generateDraft(coordinator, { calendarId })).toBeDefined(); // generating from a locked calendar is not an edit
    expect((await saveCalendar(admin, calendarInput())).status).toBe("LOCKED");
    await saveSectionWeekly(admin, calendarId, sectionB, custom([[1, 1, "ANY"]]));
    await setCalendarStatus(admin, calendarId, "ACTIVE");
    expect((await getCalendar(coordinator, calendarId)).status).toBe("ACTIVE");
    expect(await prisma.auditLog.count({ where: { action: "SCHEDULE_CALENDAR_STATUS_CHANGED", targetId: calendarId } })).toBe(6);
  });
});
