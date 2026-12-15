import { describe, expect, it } from "vitest";
import {
  BusyIndex,
  enumerateInstances,
  findConflicts,
  generateTimetable,
  proposeSlot,
  replanPlan,
  sectionRange,
  type CalendarInput,
  type PlanInput,
  type ReplanItem,
} from "@/modules/academic-operations/engine";

// 2025-01-06 is a Monday.
const slots = [
  { id: "s1", startMinutes: 9 * 60, endMinutes: 10 * 60 },
  { id: "s2", startMinutes: 10 * 60, endMinutes: 11 * 60 },
];

function calendar(overrides: Partial<CalendarInput> = {}): CalendarInput {
  return {
    startDate: "2025-01-06",
    endDate: "2025-02-02",
    workingDays: [1, 2, 3, 4, 5],
    slots,
    weekly: [1, 2, 3, 4, 5].flatMap((weekday) => [
      { weekday, slotId: "s1", pattern: "THEORY" as const },
      { weekday, slotId: "s2", pattern: "PRACTICAL" as const },
    ]),
    holidays: [],
    ...overrides,
  };
}

function plan(id: string, types: ("THEORY" | "PRACTICAL")[], over: Partial<PlanInput> = {}): PlanInput {
  return {
    planId: id,
    subjectId: `sub-${id}`,
    subjectLabel: id.toUpperCase(),
    sectionId: `div-${id}`,
    facultyId: `fac-${id}`,
    theoryRoomId: null,
    practicalRoomId: null,
    sessions: types.map((type, i) => ({ id: `${id}-${i + 1}`, sequence: i + 1, type })),
    ...over,
  };
}

describe("timetable engine", () => {
  it("distributes every theory and practical session and keeps topic order", () => {
    const types = ["THEORY", "THEORY", "PRACTICAL", "THEORY", "PRACTICAL", "THEORY"] as const;
    const result = generateTimetable({ calendar: calendar(), plans: [plan("a", [...types])], busy: [] });
    expect(result.unscheduled).toEqual([]);
    expect(result.placements).toHaveLength(6);
    expect(result.report.totals).toMatchObject({ required: 6, scheduled: 6, requiredTheory: 4, requiredPractical: 2, scheduledTheory: 4 });
    const bySeq = [...result.placements].sort((a, b) => a.sequence - b.sequence);
    for (let i = 1; i < bySeq.length; i++) {
      expect(`${bySeq[i].date}T${String(bySeq[i].startMinutes).padStart(4, "0")}` > `${bySeq[i - 1].date}T${String(bySeq[i - 1].startMinutes).padStart(4, "0")}`).toBe(true);
    }
    // Types land only in compatible slots.
    for (const p of result.placements) expect(p.slotId).toBe(p.type === "THEORY" ? "s1" : "s2");
  });

  it("spreads sessions across the semester rather than packing the first days", () => {
    const result = generateTimetable({ calendar: calendar(), plans: [plan("a", Array(8).fill("THEORY"))], busy: [] });
    const dates = result.placements.map((p) => p.date).sort();
    expect(dates[dates.length - 1] > "2025-01-20").toBe(true);
    expect(new Set(dates).size).toBe(8);
  });

  it("skips holidays, vacations and non-working days", () => {
    const cal = calendar({
      holidays: [{ name: "Break", startDate: "2025-01-06", endDate: "2025-01-17" }],
      workingDays: [1, 2, 3, 4],
    });
    const result = generateTimetable({ calendar: cal, plans: [plan("a", Array(6).fill("THEORY"))], busy: [] });
    expect(result.unscheduled).toEqual([]);
    for (const p of result.placements) {
      expect(p.date >= "2025-01-18").toBe(true);
      expect([1, 2, 3, 4]).toContain(new Date(`${p.date}T00:00:00Z`).getUTCDay());
    }
    expect(result.report.capacity.excludedHolidayDates).toBe(8);
    expect(result.report.conflicts).toEqual([]);
  });

  it("reports a shortfall instead of dropping or duplicating sessions", () => {
    // One week, one theory slot per day: five theory slots for eight sessions.
    const cal = calendar({ endDate: "2025-01-10" });
    const result = generateTimetable({ calendar: cal, plans: [plan("a", Array(8).fill("THEORY"))], busy: [] });
    expect(result.placements).toHaveLength(5);
    expect(result.unscheduled).toHaveLength(3);
    expect(result.placements.length + result.unscheduled.length).toBe(8);
    expect(new Set([...result.placements, ...result.unscheduled].map((x) => "plannedSessionId" in x && x.plannedSessionId)).size).toBe(8);
    expect(result.report.warnings[0]).toMatch(/3 of 8/);
    // The tail is unscheduled, never an earlier topic.
    expect(result.unscheduled.map((u) => u.sequence)).toEqual([6, 7, 8]);
  });

  it("reports no capacity when the weekly grid is empty", () => {
    const result = generateTimetable({ calendar: calendar({ weekly: [] }), plans: [plan("a", ["THEORY"])], busy: [] });
    expect(result.unscheduled).toHaveLength(1);
    expect(result.report.warnings.join(" ")).toMatch(/no available lecture slots/);
  });

  it("never double-books a faculty across divisions", () => {
    const shared = { facultyId: "fac-shared" };
    const result = generateTimetable({
      calendar: calendar(),
      plans: [plan("a", Array(6).fill("THEORY"), shared), plan("b", Array(6).fill("THEORY"), shared)],
      busy: [],
    });
    expect(result.unscheduled).toEqual([]);
    const keys = result.placements.map((p) => `${p.date}|${p.startMinutes}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(result.report.conflicts).toEqual([]);
    expect(result.report.skipped.faculty).toBeGreaterThan(0);
  });

  it("never double-books a division across subjects or a room across divisions", () => {
    const sameDivision = generateTimetable({
      calendar: calendar(),
      plans: [plan("a", Array(5).fill("THEORY"), { sectionId: "d" }), plan("b", Array(5).fill("THEORY"), { sectionId: "d" })],
      busy: [],
    });
    const keys = sameDivision.placements.map((p) => `${p.date}|${p.startMinutes}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(sameDivision.report.skipped.section).toBeGreaterThan(0);

    const sameRoom = generateTimetable({
      calendar: calendar(),
      plans: [plan("a", Array(5).fill("PRACTICAL"), { practicalRoomId: "lab" }), plan("b", Array(5).fill("PRACTICAL"), { practicalRoomId: "lab" })],
      busy: [],
    });
    const roomKeys = sameRoom.placements.map((p) => `${p.date}|${p.startMinutes}`);
    expect(new Set(roomKeys).size).toBe(roomKeys.length);
    expect(sameRoom.report.skipped.room).toBeGreaterThan(0);
  });

  it("respects existing bookings from published schedules", () => {
    const busy = [{ date: "2025-01-06", startMinutes: 540, endMinutes: 600, facultyId: "fac-a" }];
    const result = generateTimetable({ calendar: calendar(), plans: [plan("a", ["THEORY"])], busy, fromDate: "2025-01-06" });
    expect(`${result.placements[0].date}|${result.placements[0].startMinutes}`).not.toBe("2025-01-06|540");
  });

  it("starts new sessions after the already-scheduled predecessor and not before fromDate", () => {
    const result = generateTimetable({
      calendar: calendar(),
      plans: [plan("a", ["THEORY", "THEORY"], { after: { date: "2025-01-14", startMinutes: 540, endMinutes: 600 } })],
      busy: [],
      fromDate: "2025-01-08",
    });
    for (const p of result.placements) expect(p.date > "2025-01-14").toBe(true);
  });

  it("is deterministic and independent of input order", () => {
    const plans = [plan("a", Array(7).fill("THEORY")), plan("b", ["THEORY", "PRACTICAL", "THEORY", "PRACTICAL"]), plan("c", Array(7).fill("THEORY"))];
    const first = generateTimetable({ calendar: calendar(), plans, busy: [] });
    const second = generateTimetable({ calendar: calendar(), plans: [...plans].reverse(), busy: [] });
    expect(second.placements).toEqual(first.placements);
    expect(generateTimetable({ calendar: calendar(), plans, busy: [] })).toEqual(first);
  });

  it("falls back to a compact layout when an even spread would lose sessions", () => {
    // Three sessions in a calendar with only three theory slots: the spread must not strand any.
    const cal = calendar({ endDate: "2025-01-08" });
    const result = generateTimetable({ calendar: cal, plans: [plan("a", ["THEORY", "THEORY", "THEORY"])], busy: [] });
    expect(result.unscheduled).toEqual([]);
  });
});

describe("conflict detection", () => {
  const cal = calendar({ holidays: [{ name: "Founders Day", startDate: "2025-01-08", endDate: "2025-01-08" }] });
  const base = { type: "THEORY" as const, slotId: "s1", startMinutes: 540, endMinutes: 600, roomId: "r1", facultyId: "f1", sectionId: "d1" };

  it("flags faculty, division and room clashes", () => {
    const placements = [
      { ...base, plannedSessionId: "x1", date: "2025-01-06" },
      { ...base, plannedSessionId: "x2", date: "2025-01-06", facultyId: "f2", roomId: "r2" },
      { ...base, plannedSessionId: "x3", date: "2025-01-06", facultyId: "f3", sectionId: "d3" },
      { ...base, plannedSessionId: "x4", date: "2025-01-06", roomId: "r9", sectionId: "d9" },
    ];
    const kinds = findConflicts(cal, placements).map((c) => c.kind);
    expect(kinds).toEqual(["SECTION", "ROOM", "FACULTY"]);
  });

  it("flags holidays, off days, out-of-range dates and incompatible slots", () => {
    const conflicts = findConflicts(cal, [
      { ...base, plannedSessionId: "h", date: "2025-01-08" },
      { ...base, plannedSessionId: "w", date: "2025-01-11", facultyId: "z1", sectionId: "z1", roomId: null },
      { ...base, plannedSessionId: "o", date: "2025-03-03", facultyId: "z2", sectionId: "z2", roomId: null },
      { ...base, plannedSessionId: "p", date: "2025-01-09", type: "PRACTICAL", facultyId: "z3", sectionId: "z3", roomId: null },
    ]);
    const kinds = conflicts.map((c) => `${c.plannedSessionId}:${c.kind}`);
    expect(kinds).toContain("h:HOLIDAY");
    expect(kinds).toContain("w:CALENDAR");
    expect(kinds).toContain("o:CALENDAR");
    expect(kinds).toContain("p:PATTERN");
  });

  it("detects clashes against existing bookings and overlapping slots of other calendars", () => {
    const busy = [{ date: "2025-01-06", startMinutes: 570, endMinutes: 630, facultyId: "f1" }];
    const conflicts = findConflicts(cal, [{ ...base, plannedSessionId: "x", date: "2025-01-06" }], busy);
    expect(conflicts.map((c) => c.kind)).toContain("FACULTY");
    expect(new BusyIndex(busy).clash({ date: "2025-01-06", startMinutes: 630, endMinutes: 690, facultyId: "f1" })).toBeNull();
  });
});

describe("instances", () => {
  it("lists slots for working, non-holiday days only", () => {
    const cal = calendar({ endDate: "2025-01-12", holidays: [{ name: "H", startDate: "2025-01-07", endDate: "2025-01-07" }] });
    const { instances, excludedHolidayDates } = enumerateInstances(cal);
    expect(instances.map((i) => i.date)).not.toContain("2025-01-07");
    expect(instances.map((i) => i.date)).not.toContain("2025-01-11");
    expect(instances).toHaveLength(8);
    expect(excludedHolidayDates).toBe(1);
  });
});

describe("re-planning after a change", () => {
  const cal = calendar({ endDate: "2025-01-17" });
  const p = plan("a", []);
  const pos = (date: string, slotId = "s1") => {
    const slot = slots.find((s) => s.id === slotId)!;
    return { date, slotId, startMinutes: slot.startMinutes, endMinutes: slot.endMinutes };
  };
  const fixed = (id: string, seq: number, date: string): ReplanItem => ({ id, sequence: seq, type: "THEORY", state: "FIXED", position: pos(date) });
  const movable = (id: string, seq: number, date: string): ReplanItem => ({ id, sequence: seq, type: "THEORY", state: "MOVABLE", position: pos(date) });
  const gap = (id: string, seq: number): ReplanItem => ({ id, sequence: seq, type: "THEORY", state: "UNSCHEDULED" });
  const input = (items: ReplanItem[], allowShift: boolean) => ({ calendar: cal, plan: p, items, busy: [], fromDate: "2025-01-06", allowShift });

  it("fills the gap with a free slot without moving anything", () => {
    const result = replanPlan(input([fixed("1", 1, "2025-01-06"), gap("2", 2), movable("3", 3, "2025-01-10")], true));
    expect(result.shifted).toBe(0);
    expect(result.changes).toHaveLength(1);
    expect(result.changes[0]).toMatchObject({ plannedSessionId: "2", kind: "NEW" });
    expect(result.changes[0].to.date > "2025-01-06" && result.changes[0].to.date < "2025-01-10").toBe(true);
  });

  it("leaves the gap when shifting is not allowed and no free slot precedes the next session", () => {
    const result = replanPlan(input([fixed("1", 1, "2025-01-06"), gap("2", 2), movable("3", 3, "2025-01-07")], false));
    expect(result.changes).toEqual([]);
    expect(result.unplaced.map((u) => u.plannedSessionId)).toEqual(["2"]);
  });

  it("shifts only the sessions the gap pushes, keeping topic order", () => {
    const result = replanPlan(
      input([fixed("1", 1, "2025-01-06"), gap("2", 2), movable("3", 3, "2025-01-07"), movable("4", 4, "2025-01-08"), movable("5", 5, "2025-01-15")], true),
    );
    expect(result.unplaced).toEqual([]);
    expect(result.shifted).toBe(2);
    const moved = result.changes.filter((c) => c.kind === "MOVED").map((c) => c.plannedSessionId);
    expect(moved).toEqual(["3", "4"]);
    // Session 5 was already after its predecessor and is untouched.
    expect(result.changes.find((c) => c.plannedSessionId === "5")).toBeUndefined();
    const order = [...result.changes].sort((a, b) => a.to.sequence - b.to.sequence).map((c) => c.to.date);
    expect([...order].sort()).toEqual(order);
  });

  it("never moves fixed (completed) sessions and reports when nothing fits", () => {
    const tight = { ...input([fixed("1", 1, "2025-01-17"), gap("2", 2)], true), fromDate: "2025-01-06" };
    const result = replanPlan(tight);
    expect(result.changes).toEqual([]);
    expect(result.unplaced[0].plannedSessionId).toBe("2");
  });

  it("proposes the earliest free slot for a replacement", () => {
    const busy = [{ date: "2025-01-06", startMinutes: 540, endMinutes: 600, facultyId: "fac-a" }];
    const slot = proposeSlot(cal, { type: "THEORY", facultyId: "fac-a", sectionId: "d", roomId: null }, busy, "2025-01-06");
    expect(slot).toMatchObject({ date: "2025-01-07", slotId: "s1" });
  });
});

describe("section date windows", () => {
  const sectioned = (windows: CalendarInput["sectionWindows"] = {}) =>
    calendar({
      startDate: "2025-01-06",
      endDate: "2025-02-28",
      defaultRange: { startDate: "2025-01-06", endDate: "2025-02-02" },
      sectionWindows: windows,
      holidays: [{ startDate: "2025-01-22", endDate: "2025-01-22", name: "Fest" }],
    });

  it("inherits defaults and applies start-only, end-only and both overrides", () => {
    const cal = sectioned({
      s: { startDate: "2025-01-20", endDate: "2025-02-02" },
      e: { startDate: "2025-01-06", endDate: "2025-02-20" },
      b: { startDate: "2025-01-20", endDate: "2025-02-20" },
    });
    expect(sectionRange(cal, "none")).toEqual({ startDate: "2025-01-06", endDate: "2025-02-02" });
    expect(sectionRange(cal, "s").startDate).toBe("2025-01-20");
    expect(sectionRange(cal, "e").endDate).toBe("2025-02-20");
    expect(sectionRange(cal, "b")).toEqual({ startDate: "2025-01-20", endDate: "2025-02-20" });
    expect(sectionRange(calendar(), "x")).toEqual({ startDate: "2025-01-06", endDate: "2025-02-02" });
  });

  it("never schedules outside a section's window while sharing one calendar", () => {
    const cal = sectioned({ "div-b": { startDate: "2025-01-20", endDate: "2025-02-20" } });
    const result = generateTimetable({
      calendar: cal,
      plans: [plan("a", Array(8).fill("THEORY")), plan("b", Array(8).fill("THEORY"))],
      busy: [],
    });
    expect(result.unscheduled).toEqual([]);
    const dates = (section: string) => result.placements.filter((p) => p.sectionId === section).map((p) => p.date).sort();
    expect(dates("div-a")[0] >= "2025-01-06" && dates("div-a").at(-1)! <= "2025-02-02").toBe(true);
    expect(dates("div-b")[0] >= "2025-01-20" && dates("div-b").at(-1)! <= "2025-02-20").toBe(true);
    expect(dates("div-b").at(-1)! > "2025-02-02").toBe(true);
    expect(result.placements.some((p) => p.date === "2025-01-22")).toBe(false);
  });

  it("leaves sessions unscheduled when a narrow window has no room, and flags out-of-window dates", () => {
    const cal = sectioned({ "div-a": { startDate: "2025-01-06", endDate: "2025-01-07" } });
    const result = generateTimetable({ calendar: cal, plans: [plan("a", Array(4).fill("THEORY"))], busy: [] });
    expect(result.placements.every((p) => p.date <= "2025-01-07")).toBe(true);
    expect(result.unscheduled.length).toBeGreaterThan(0);

    const placement = { plannedSessionId: "x", date: "2025-01-13", slotId: "s1", startMinutes: 540, endMinutes: 600, type: "THEORY" as const, facultyId: "f", sectionId: "div-a", roomId: null };
    expect(findConflicts(cal, [placement], []).map((c) => c.kind)).toContain("CALENDAR");
  });

  it("still detects faculty conflicts across sections with different windows", () => {
    const cal = sectioned({ "div-b": { startDate: "2025-01-06", endDate: "2025-02-20" } });
    const result = generateTimetable({
      calendar: cal,
      plans: [plan("a", ["THEORY"], { facultyId: "shared" }), plan("b", ["THEORY"], { facultyId: "shared" })],
      busy: [],
    });
    const keys = result.placements.map((p) => `${p.date}|${p.startMinutes}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
