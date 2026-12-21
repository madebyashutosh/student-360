import { COHORTS, DEPARTMENTS, academicYearLabel, type Cohort, type DeptKey, type ProgramKey, STAFF } from "./catalog";
import { CURRENT_AY } from "./config";
import { addDays } from "./runtime";

/** The institutional calendar the demo is written against: two terms per academic year, odd semesters first. */
export type Parity = 1 | 2;

export interface Break {
  name: string;
  kind: "HOLIDAY" | "VACATION" | "NON_WORKING" | "SPECIAL_WORKING";
  start: string;
  end: string;
  followsWeekday?: number;
}

export interface Term {
  key: string;
  academicYear: string;
  parity: Parity;
  /** Calendar start (registration week) and end (last examination day). */
  start: string;
  end: string;
  /** Last teaching day; examinations follow. */
  teachingEnd: string;
  breaks: Break[];
}

const b = (kind: Break["kind"], name: string, start: string, end = start, followsWeekday?: number): Break => ({ kind, name, start, end, followsWeekday });
const H = (name: string, date: string) => b("HOLIDAY", name, date);
const NW = (name: string, start: string, end: string) => b("NON_WORKING", name, start, end);

export const TERMS: Term[] = [
  {
    key: "2024-25/1", academicYear: "2024-25", parity: 1, start: "2024-07-29", end: "2025-01-03", teachingEnd: "2024-12-13",
    breaks: [
      NW("Semester registration and orientation", "2024-07-29", "2024-08-02"), H("Independence Day", "2024-08-15"), H("Eid-e-Milad", "2024-09-16"),
      NW("Internal Assessment I", "2024-09-23", "2024-09-27"), H("Gandhi Jayanti", "2024-10-02"), b("VACATION", "Diwali break", "2024-10-28", "2024-11-03"),
      NW("Internal Assessment II", "2024-11-11", "2024-11-15"), b("SPECIAL_WORKING", "Saturday working (follows Monday)", "2024-12-07", "2024-12-07", 1),
      NW("End-semester examinations", "2024-12-16", "2025-01-03"),
    ],
  },
  {
    key: "2024-25/2", academicYear: "2024-25", parity: 2, start: "2025-01-06", end: "2025-05-30", teachingEnd: "2025-05-09",
    breaks: [
      NW("Semester registration and orientation", "2025-01-06", "2025-01-10"), H("Makar Sankranti / Pongal", "2025-01-14"),
      NW("Internal Assessment I", "2025-02-24", "2025-02-28"), H("Holi", "2025-03-14"), b("SPECIAL_WORKING", "Saturday working (follows Friday)", "2025-03-22", "2025-03-22", 5),
      H("Eid-ul-Fitr", "2025-03-31"), NW("Internal Assessment II", "2025-04-07", "2025-04-11"), H("Dr. Ambedkar Jayanti", "2025-04-14"), H("Good Friday", "2025-04-18"),
      H("Maharashtra Day", "2025-05-01"), NW("End-semester examinations", "2025-05-12", "2025-05-30"),
    ],
  },
  {
    key: "2025-26/1", academicYear: "2025-26", parity: 1, start: "2025-07-28", end: "2026-01-02", teachingEnd: "2025-12-12",
    breaks: [
      NW("Semester registration and orientation", "2025-07-28", "2025-08-01"), H("Independence Day", "2025-08-15"), H("Ganesh Chaturthi", "2025-08-27"),
      NW("Internal Assessment I", "2025-09-22", "2025-09-26"), H("Gandhi Jayanti / Dussehra", "2025-10-02"), b("VACATION", "Diwali break", "2025-10-20", "2025-10-26"),
      NW("Internal Assessment II", "2025-11-10", "2025-11-14"), b("SPECIAL_WORKING", "Saturday working (follows Friday)", "2025-11-29", "2025-11-29", 5),
      NW("End-semester examinations", "2025-12-15", "2026-01-02"),
    ],
  },
  {
    key: "2025-26/2", academicYear: "2025-26", parity: 2, start: "2026-01-05", end: "2026-05-29", teachingEnd: "2026-05-08",
    breaks: [
      NW("Semester registration and orientation", "2026-01-05", "2026-01-09"), H("Makar Sankranti / Pongal", "2026-01-14"), H("Republic Day", "2026-01-26"),
      NW("Internal Assessment I", "2026-02-23", "2026-02-27"), H("Holi", "2026-03-04"), b("SPECIAL_WORKING", "Saturday working (follows Thursday)", "2026-03-14", "2026-03-14", 4),
      H("Eid-ul-Fitr", "2026-03-20"), H("Good Friday", "2026-04-03"), NW("Internal Assessment II", "2026-04-06", "2026-04-10"), H("Dr. Ambedkar Jayanti", "2026-04-14"),
      H("Maharashtra Day", "2026-05-01"), NW("End-semester examinations", "2026-05-11", "2026-05-29"),
    ],
  },
  {
    key: "2026-27/1", academicYear: "2026-27", parity: 1, start: "2026-07-27", end: "2027-01-29", teachingEnd: "2027-01-08",
    breaks: [
      NW("Semester registration and orientation", "2026-07-27", "2026-07-31"), H("Raksha Bandhan", "2026-08-28"), H("Ganesh Chaturthi", "2026-09-14"),
      NW("Internal Assessment I", "2026-09-21", "2026-09-25"), H("Gandhi Jayanti", "2026-10-02"), H("Dussehra", "2026-10-20"), b("SPECIAL_WORKING", "Saturday working (follows Friday)", "2026-10-31", "2026-10-31", 5),
      b("VACATION", "Diwali break", "2026-11-06", "2026-11-15"), NW("Internal Assessment II", "2026-11-23", "2026-11-27"), b("SPECIAL_WORKING", "Saturday working (follows Thursday)", "2026-12-12", "2026-12-12", 4),
      b("VACATION", "Winter break", "2026-12-24", "2027-01-01"), NW("End-semester examinations", "2027-01-11", "2027-01-29"),
    ],
  },
  {
    key: "2026-27/2", academicYear: "2026-27", parity: 2, start: "2027-02-01", end: "2027-06-25", teachingEnd: "2027-06-04",
    breaks: [
      NW("Semester registration and orientation", "2027-02-01", "2027-02-05"), NW("Internal Assessment I", "2027-03-15", "2027-03-19"), H("Holi", "2027-03-22"), H("Good Friday", "2027-03-26"),
      H("Dr. Ambedkar Jayanti", "2027-04-14"), NW("Internal Assessment II", "2027-04-26", "2027-04-30"), NW("End-semester examinations", "2027-06-07", "2027-06-25"),
    ],
  },
];

/** A cohort studying a semester in a term. */
export interface Studying {
  cohort: Cohort;
  dept: DeptKey;
  semester: number;
}

const DEPT_OF: Record<ProgramKey, DeptKey> = { BTCSE: "CSE", BTAIML: "CSE", MCA: "CSE", BTECE: "ECE", BTME: "ME", MBA: "MGT" };
export const TOTAL_SEMESTERS: Record<ProgramKey, number> = { BTCSE: 8, BTAIML: 8, MCA: 4, BTECE: 8, BTME: 8, MBA: 4 };
/** Earliest term the demo keeps lecture history for (matches the examination and attendance history). */
export const FIRST_AY_START = 2024;

/** The semester a cohort is in during a term, or null when it is not enrolled then. */
export function semesterIn(c: Cohort, term: Term): number | null {
  const yearIndex = Number(term.academicYear.slice(0, 4)) - c.admissionYear;
  if (yearIndex < 0) return null;
  const semester = yearIndex * 2 + term.parity;
  return semester >= 1 && semester <= TOTAL_SEMESTERS[c.program] ? semester : null;
}

export function studyingIn(term: Term): Studying[] {
  return COHORTS.flatMap((cohort) => {
    const semester = semesterIn(cohort, term);
    return semester === null ? [] : [{ cohort, dept: DEPT_OF[cohort.program], semester }];
  });
}

export const termIsCurrent = (term: Term, today: string) => term.start <= today && today <= term.end;
/** The day before the semester starts: plans are written and published ahead of time. */
export const planningDay = (term: Term) => addDays(term.start, -14);
export const CURRENT_TERM = TERMS.find((t) => t.academicYear === CURRENT_AY && t.parity === 1)!;

// ---- staff joining dates (also their account creation dates) ----
const JOINED: Record<string, string> = {
  admin: "2019-01-14", "admin.registrar": "2019-03-04",
  "hod.cse": "2019-02-11", "dean.engg": "2019-02-18", "hod.ece": "2019-06-17", "hod.me": "2019-06-24", "hod.mgt": "2019-08-05",
  "faculty1.cse": "2019-07-08", "faculty2.cse": "2020-06-22", "faculty3.cse": "2021-01-18", "faculty4.cse": "2022-07-11", "faculty5.cse": "2026-06-18", "faculty7.cse": "2023-07-17", "faculty8.cse": "2024-01-15",
  "faculty1.ece": "2019-07-15", "faculty2.ece": "2021-07-05", "faculty3.ece": "2026-07-06",
  "faculty1.me": "2019-07-22", "faculty2.me": "2020-08-10", "faculty3.me": "2026-06-25",
  "faculty1.mgt": "2019-08-12", "faculty2.mgt": "2021-08-16", "faculty3.mgt": "2026-07-14",
  "mentor1.cse": "2020-01-13", "mentor2.cse": "2021-09-06", "mentor3.cse": "2022-01-17", "mentor4.cse": "2023-02-20",
  "mentor1.ece": "2020-02-03", "mentor2.ece": "2023-07-10", "mentor1.me": "2020-03-09", "mentor2.me": "2024-01-22", "mentor1.mgt": "2021-02-15", "mentor2.mgt": "2024-07-08",
  "exam.cse": "2019-09-02", "exam.ece": "2019-09-16", "exam.me": "2020-09-14", "exam.mgt": "2022-09-12",
  "coordinator.cse": "2019-10-07", "coordinator.ece": "2021-10-11",
  placement1: "2020-11-02", placement2: "2024-11-18", events1: "2021-11-08", events2: "2023-11-13",
  // Recent additions: accounts created through the second half of 2026 (also fills the "new accounts" trend).
  "faculty4.ece": "2026-09-07", "faculty4.me": "2026-10-12", "faculty4.mgt": "2026-11-02", "faculty6.cse": "2026-11-23", events3: "2026-08-24", placement3: "2026-12-01",
};

export function joinedOn(local: string): string {
  const joined = JOINED[local];
  if (!joined) throw new Error(`No joining date for staff ${local}`);
  return joined;
}

/** Faculty who had joined the department by the given day. */
export const facultyOf = (dept: DeptKey, day: string) => STAFF.filter((s) => s.role === "FACULTY" && s.dept === dept && joinedOn(s.local) <= day);

/** First teaching day: the Monday after the registration week that opens every term. */
export const teachingStart = (term: Term) => addDays(term.breaks[0].end, 3);
export const termStartYear = (term: Term) => Number(term.academicYear.slice(0, 4));
export const labelOf = (startYear: number) => academicYearLabel(startYear);
export const departmentSemesters = (dept: DeptKey) => DEPARTMENTS.find((d) => d.key === dept)!.semesters;
