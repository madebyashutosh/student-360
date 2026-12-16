import { describe, expect, it } from "vitest";
import { calendarSchema, sectionWeeklySchema } from "@/modules/academic-operations/schemas";
import { slotWarnings } from "@/modules/academic-operations/calendar";

const base = {
  departmentId: "11111111-1111-4111-8111-111111111111",
  academicYear: "2030-31",
  semester: 1,
  startDate: "2030-07-01",
  endDate: "2030-10-31",
  workingDays: [1, 2, 3, 4, 5],
  lectureMinutes: 60,
  slots: [{ number: 1, kind: "LECTURE", start: "09:00", end: "10:00" }],
  weekly: [{ weekday: 1, slotNumber: 1, pattern: "ANY" }],
};
const special = (over: Record<string, unknown> = {}) => ({ name: "Make-up Saturday", kind: "SPECIAL_WORKING", startDate: "2030-07-13", endDate: "2030-07-13", followsWeekday: 1, ...over });
const parse = (holidays: unknown[]) => calendarSchema.safeParse({ ...base, holidays });
const messages = (holidays: unknown[]) => {
  const result = parse(holidays);
  return result.success ? [] : result.error.issues.map((i) => i.message);
};

describe("special working days in the calendar schema", () => {
  it("accepts a single date that follows a working weekday", () => {
    expect(parse([special()]).success).toBe(true);
  });

  it("requires a single date, a weekday and a date inside the semester", () => {
    expect(messages([special({ endDate: "2030-07-14" })]).join()).toMatch(/single date/);
    expect(messages([special({ followsWeekday: null })]).join()).toMatch(/choose the weekday/);
    expect(messages([special({ followsWeekday: 6 })]).join()).toMatch(/working day of the week/);
    expect(messages([special({ startDate: "2031-01-04", endDate: "2031-01-04" })]).join()).toMatch(/outside the semester/);
  });

  it("rejects a special day inside a holiday, vacation or non-working range", () => {
    for (const kind of ["HOLIDAY", "VACATION", "NON_WORKING"]) {
      const off = { name: "Break", kind, startDate: "2030-07-10", endDate: "2030-07-20" };
      expect(messages([off, special()]).join()).toMatch(/falls within "Break"/);
    }
    expect(parse([{ name: "Break", kind: "VACATION", startDate: "2030-07-20", endDate: "2030-07-25" }, special()]).success).toBe(true);
  });
});

describe("section weekly schema", () => {
  it("defaults to no acknowledgement and no cells, and bounds the cells", () => {
    expect(sectionWeeklySchema.parse({ mode: "INHERIT" })).toEqual({ mode: "INHERIT", cells: [], acknowledgeImpact: false });
    expect(sectionWeeklySchema.safeParse({ mode: "CUSTOM", cells: [{ weekday: 7, slotNumber: 1, pattern: "ANY" }] }).success).toBe(false);
    expect(sectionWeeklySchema.safeParse({ mode: "CUSTOM", cells: [{ weekday: 1, slotNumber: 1, pattern: "SOMETIMES" }] }).success).toBe(false);
    expect(sectionWeeklySchema.safeParse({ mode: "SOMETIMES" }).success).toBe(false);
  });
});

describe("slot duration warnings", () => {
  it("warns about lecture slots whose length differs from the lecture duration, and only those", () => {
    const slots = [
      { number: 1, kind: "LECTURE", startMinutes: 540, endMinutes: 600 },
      { number: 2, kind: "LECTURE", startMinutes: 600, endMinutes: 645 },
      { number: 3, kind: "BREAK", startMinutes: 645, endMinutes: 660 },
    ];
    expect(slotWarnings(slots, 60)).toEqual(["Slot 2 is 45 minutes long, but the lecture duration is 60 minutes."]);
    expect(slotWarnings(slots.slice(0, 1), 60)).toEqual([]);
  });
});
