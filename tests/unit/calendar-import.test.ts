import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { parseCalendarWorkbook, parseClock } from "@/modules/academic-operations/calendar-import";

interface Book {
  section?: Record<string, unknown>;
  slots?: unknown[][];
  weekly?: unknown[][];
  omit?: ("Section" | "Slots" | "Weekly")[];
}

async function workbook(book: Book = {}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  if (!book.omit?.includes("Section")) {
    const sheet = wb.addWorksheet("Section");
    const section = { "Academic year": "2030-31", Semester: 1, Program: "BTECH", "Admission year": 2030, Section: "A", ...book.section };
    for (const [key, value] of Object.entries(section)) if (value !== undefined) sheet.addRow([key, value]);
  }
  if (!book.omit?.includes("Slots")) {
    const sheet = wb.addWorksheet("Slots");
    sheet.addRow(["Slot", "Label", "Start", "End", "Type"]);
    for (const row of book.slots ?? [[1, "", "09:00", "10:00", "LECTURE"], [2, "", "10:00", "11:00", "LECTURE"]]) sheet.addRow(row);
  }
  if (!book.omit?.includes("Weekly")) {
    const sheet = wb.addWorksheet("Weekly");
    sheet.addRow(["Slot", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]);
    for (const row of book.weekly ?? [[1, "THEORY", "", "theory", "", "ANY", ""], [2, "", "PRACTICAL", "", "", "", ""]]) sheet.addRow(row);
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const errors = (p: Awaited<ReturnType<typeof parseCalendarWorkbook>>) => p.issues.filter((i) => i.severity === "ERROR");

describe("parseCalendarWorkbook", () => {
  it("reads a valid workbook: section, slots and the weekly cells", async () => {
    const parsed = await parseCalendarWorkbook(await workbook());
    expect(errors(parsed)).toEqual([]);
    expect(parsed.section).toEqual({ academicYear: "2030-31", semester: 1, program: "BTECH", admissionYear: 2030, section: "A" });
    expect(parsed.slots.map((s) => [s.number, s.start, s.end, s.kind])).toEqual([[1, "09:00", "10:00", "LECTURE"], [2, "10:00", "11:00", "LECTURE"]]);
    expect(parsed.weekly.map((w) => [w.slotNumber, w.weekday, w.pattern])).toEqual([[1, 1, "THEORY"], [1, 3, "THEORY"], [1, 5, "ANY"], [2, 2, "PRACTICAL"]]);
  });

  it("reports row-level errors for invalid patterns, bad times, duplicate and bad slots", async () => {
    const parsed = await parseCalendarWorkbook(
      await workbook({
        slots: [[1, "", "09:00", "10:00", "LECTURE"], [1, "", "10:00", "11:00", "LECTURE"], [2, "", "25:00", "11:00", "LECTURE"], [3, "", "11:00", "10:00", "LECTURE"], [4, "", "11:00", "12:00", "NAP"], ["x", "", "12:00", "13:00", "LECTURE"]],
        weekly: [[1, "THEORY", "MAYBE", "", "", "", ""], [1, "THEORY", "", "", "", "", ""], ["two", "ANY", "", "", "", "", ""]],
      }),
    );
    const messages = errors(parsed).map((i) => `${i.sheet}:${i.row}:${i.message}`);
    expect(messages.some((m) => /^Slots:3:.*listed more than once/.test(m))).toBe(true);
    expect(messages.some((m) => /^Slots:4:.*not a valid time/.test(m))).toBe(true);
    expect(messages.some((m) => /^Slots:5:.*end time must be after/.test(m))).toBe(true);
    expect(messages.some((m) => /^Slots:6:.*must be LECTURE, BREAK or LUNCH/.test(m))).toBe(true);
    expect(messages.some((m) => /^Slots:7:.*whole number/.test(m))).toBe(true);
    expect(messages.some((m) => /^Weekly:2:.*"MAYBE" is not valid/.test(m))).toBe(true);
    expect(messages.some((m) => /^Weekly:3:.*more than one row/.test(m))).toBe(true);
    expect(messages.some((m) => /^Weekly:4:.*must be a slot number/.test(m))).toBe(true);
  });

  it("reports missing sheets and missing section details", async () => {
    const parsed = await parseCalendarWorkbook(await workbook({ omit: ["Slots", "Weekly"], section: { Section: undefined, "Admission year": "soon" } }));
    const messages = errors(parsed).map((i) => i.message);
    expect(messages).toEqual(expect.arrayContaining(['The workbook has no "Slots" sheet.', 'The workbook has no "Weekly" sheet.']));
    expect(messages.some((m) => m.includes('"Section" is missing'))).toBe(true);
    expect(messages.some((m) => m.includes('"Admission year" is missing'))).toBe(true);
  });

  it("scopes problems so corrections replace only the cell problems", async () => {
    const parsed = await parseCalendarWorkbook(await workbook({ slots: [[1, "", "bad", "10:00", "LECTURE"]], weekly: [[1, "NOPE", "", "", "", "", ""]] }));
    expect(errors(parsed).find((i) => i.sheet === "Slots")?.scope).toBe("SLOTS");
    expect(errors(parsed).find((i) => i.sheet === "Weekly")?.scope).toBe("CELLS");
  });

  it("rejects a file that is not a workbook", async () => {
    await expect(parseCalendarWorkbook(Buffer.from("not an xlsx"))).rejects.toMatchObject({ status: 400 });
  });
});

describe("parseClock", () => {
  it("reads text, Excel time fractions and dates, and refuses everything else", () => {
    expect(parseClock("9:05")).toBe("09:05");
    expect(parseClock("09:00:00")).toBe("09:00");
    expect(parseClock(0.375)).toBe("09:00");
    expect(parseClock(new Date(Date.UTC(1899, 11, 30, 14, 30)))).toBe("14:30");
    for (const bad of ["24:00", "9:60", "nine", "", 1.5, null, undefined]) expect(parseClock(bad as never)).toBeNull();
  });
});
