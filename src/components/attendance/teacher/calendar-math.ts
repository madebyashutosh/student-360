import type { ClassAttendanceState, TeacherClass } from "@/modules/attendance/shared";

export const monthOf = (iso: string) => iso.slice(0, 7);

/** First and last day (YYYY-MM-DD) of a YYYY-MM month. */
export function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
}

/** Calendar cells for a month, Monday first; null pads the leading and trailing days. */
export function monthCells(month: string): (string | null)[] {
  const { from, to } = monthRange(month);
  const lead = (new Date(`${from}T00:00:00Z`).getUTCDay() + 6) % 7;
  const days = Number(to.slice(8));
  const cells: (string | null)[] = [...Array<null>(lead).fill(null), ...Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`)];
  while (cells.length % 7) cells.push(null);
  return cells;
}

/** The state that decides a day's colour: what needs the teacher's attention comes first. */
const PRIORITY: ClassAttendanceState[] = ["MISSED", "PENDING", "DRAFT", "UPCOMING", "DONE"];
export function dayState(classes: TeacherClass[]): ClassAttendanceState | null {
  return PRIORITY.find((s) => classes.some((c) => c.state === s)) ?? null;
}

export function groupByDate(classes: TeacherClass[]): Map<string, TeacherClass[]> {
  const out = new Map<string, TeacherClass[]>();
  for (const c of classes) out.set(c.date, [...(out.get(c.date) ?? []), c]);
  return out;
}

/** The day to open: the requested one, else today when in this month, else the first day needing attention, else the first class. */
export function pickDate(month: string, requested: string | undefined, today: string, byDate: Map<string, TeacherClass[]>): string | null {
  if (requested && monthOf(requested) === month) return requested;
  if (monthOf(today) === month) return today;
  const needs = [...byDate].find(([, cs]) => cs.some((c) => c.state === "PENDING" || c.state === "MISSED" || c.state === "DRAFT"));
  return needs?.[0] ?? [...byDate.keys()][0] ?? null;
}
