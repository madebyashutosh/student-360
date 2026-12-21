import { saveRoom, roomSchema, saveCalendar, calendarSchema, createPlan, planSchema, generateDraft, publishDraft, saveFacultyUnavailability, facultyUnavailabilitySchema, saveAlertConfig, alertConfigSchema, setCalendarStatus, saveSectionDates, sectionDatesSchema } from "@/modules/academic-operations";
import { createVersion, createVersionSchema, publishVersion, publishVersionSchema, saveTeachingPlan, saveTeachingPlanSchema } from "@/modules/subjects";
import { assignFaculty, assignmentSchema } from "@/modules/attendance";
import type { Actor } from "@/lib/permissions/types";
import { email } from "./config";
import { type DeptKey } from "./catalog";
import { subjectsFor } from "./academics";
import type { Structure } from "./structure";
import { buildTree } from "./syllabus";
import { CURRENT_TERM, TERMS, facultyOf, planningDay, studyingIn, teachingStart, type Studying, type Term } from "./timeline";
import { actorFor, addDays, atTime, attempt, created, existing, hashSeed, log, prisma, TODAY } from "./runtime";

// ---- rooms ----
const ROOMS: { dept: DeptKey; classrooms: number; labs: { suffix: string; name: string }[] }[] = [
  { dept: "CSE", classrooms: 8, labs: [{ suffix: "L1", name: "Computer Lab 1" }, { suffix: "L2", name: "Computer Lab 2" }] },
  { dept: "ECE", classrooms: 4, labs: [{ suffix: "L1", name: "Electronics Lab" }, { suffix: "L2", name: "Communication Lab" }] },
  { dept: "ME", classrooms: 4, labs: [{ suffix: "L1", name: "Workshop and Machines Lab" }, { suffix: "L2", name: "CAD/CAM Lab" }] },
  { dept: "MGT", classrooms: 3, labs: [{ suffix: "L1", name: "Analytics Lab" }] },
];
const FLOOR_NO: Record<DeptKey, number> = { CSE: 1, ECE: 2, ME: 3, MGT: 4 };

export interface RoomSet {
  classrooms: Record<string, string[]>;
  labs: Record<string, string[]>;
}

export async function seedRooms(admin: Actor, structure: Structure): Promise<RoomSet> {
  const set: RoomSet = { classrooms: {}, labs: {} };
  for (const spec of ROOMS) {
    set.classrooms[spec.dept] = [];
    set.labs[spec.dept] = [];
    const rooms = [
      ...Array.from({ length: spec.classrooms }, (_, i) => ({ code: `DEMO-${spec.dept}-${FLOOR_NO[spec.dept]}0${i + 1}`, name: `Classroom ${FLOOR_NO[spec.dept]}0${i + 1} (${spec.dept} Block)`, kind: "CLASSROOM" as const })),
      ...spec.labs.map((l) => ({ code: `DEMO-${spec.dept}-${l.suffix}`, name: l.name, kind: "LAB" as const })),
    ];
    for (const r of rooms) {
      let row = await prisma.academicRoom.findUnique({ where: { code: r.code }, select: { id: true } });
      if (row) existing("rooms");
      else {
        await attempt(`room ${r.code}`, async () => {
          const view = await saveRoom(admin, roomSchema.parse({ ...r, departmentId: structure.deptId[spec.dept] }));
          row = { id: view.id };
          created("rooms");
        });
      }
      if (row) (r.kind === "LAB" ? set.labs : set.classrooms)[spec.dept].push(row.id);
    }
  }
  return set;
}

// ---- who manages what ----
const coordinatorOf = (dept: DeptKey) => (dept === "CSE" || dept === "ECE" ? actorFor(email(`coordinator.${dept.toLowerCase()}`)) : undefined);
/** The academic coordinator of the department where there is one, otherwise the administrator. */
export async function managerFor(dept: DeptKey, admin: Actor): Promise<Actor> {
  return (await coordinatorOf(dept)) ?? admin;
}

// ---- master lecture plan versions (Subject Management) ----
const SECOND_VERSIONS: Record<string, string> = {
  "Data Structures": "Advanced Structures: Tries and suffix structures; Segment trees and Fenwick trees; Skip lists and probabilistic structures",
  "Database Management Systems": "Modern Data Platforms: NoSQL data models; Distributed SQL and sharding; Data lakes and lakehouses",
  "Operating Systems": "Virtualisation and Containers: Hypervisors and virtual machines; Container isolation with namespaces and cgroups; Serverless runtimes",
  "Computer Networks": "Modern Networking: Software-defined networking; Content delivery networks; QUIC and HTTP/3",
  "Software Engineering": "Modern Engineering Practice: Continuous delivery pipelines; Infrastructure as code; Observability and incident response",
  "Machine Learning": "Responsible and Applied ML: Fairness and bias auditing; Model deployment and MLOps; Explainability with SHAP and LIME",
  "Cloud Computing": "Cloud-native Operations: Service meshes; FinOps and cost optimisation; Platform engineering",
};

/** Subjects studied in any term, by catalogue key. */
function neededSubjects(): Map<string, { name: string; firstTerm: Term }> {
  const out = new Map<string, { name: string; firstTerm: Term }>();
  for (const term of TERMS) {
    for (const s of studyingIn(term)) {
      for (const subject of subjectsFor(s.cohort, s.semester)) if (!out.has(subject.key)) out.set(subject.key, { name: subject.name, firstTerm: term });
    }
  }
  return out;
}

async function versionExists(subjectId: string, version: number) {
  return (await prisma.lecturePlanVersion.count({ where: { subjectId, version } })) > 0;
}

/** Version 1 of every subject's teaching plan, written and published before the first term it is used in. */
export async function seedPlanVersions(admin: Actor, subjectIds: Map<string, string>): Promise<void> {
  for (const [key, { name, firstTerm }] of neededSubjects()) {
    const subjectId = subjectIds.get(key);
    if (!subjectId) continue;
    if (await versionExists(subjectId, 1)) {
      existing("lecture plan versions");
      continue;
    }
    await attempt(`plan version ${key}`, () =>
      atTime(addDays(planningDay(firstTerm), -20), 600, async () => {
        const draft = await createVersion(admin, subjectId, createVersionSchema.parse({ title: `${name} lecture plan`, effectiveAcademicYear: firstTerm.academicYear, changeSummary: "Initial teaching plan" }));
        await saveTeachingPlan(admin, draft.id, saveTeachingPlanSchema.parse({ tree: buildTree(name) }));
        await publishVersion(admin, draft.id, publishVersionSchema.parse({ changeSummary: "Initial teaching plan approved by the department" }));
        created("lecture plan versions");
      }),
    );
  }
}

/** A revised plan for a few core subjects, published shortly before the current year, so version history has content. */
export async function seedRevisedVersions(admin: Actor, subjectIds: Map<string, string>): Promise<void> {
  const day = addDays(planningDay(CURRENT_TERM), -35);
  if (day >= TODAY) return;
  for (const [key, { name }] of neededSubjects()) {
    const extra = SECOND_VERSIONS[name];
    const subjectId = subjectIds.get(key);
    if (!extra || !subjectId) continue;
    if (await versionExists(subjectId, 2)) {
      existing("lecture plan versions");
      continue;
    }
    await attempt(`plan version 2 ${key}`, () =>
      atTime(day, 600, async () => {
        const draft = await createVersion(admin, subjectId, createVersionSchema.parse({ title: `${name} lecture plan`, effectiveAcademicYear: CURRENT_TERM.academicYear, changeSummary: "Added a module on current industry practice" }));
        await saveTeachingPlan(admin, draft.id, saveTeachingPlanSchema.parse({ tree: buildTree(name, extra) }));
        await publishVersion(admin, draft.id, publishVersionSchema.parse({ changeSummary: "Revised after the annual curriculum review: adds a module on current practice" }));
        created("lecture plan versions");
      }),
    );
  }
}

// ---- calendars ----
const t = (number: number, start: string, end: string, kind: "LECTURE" | "BREAK" | "LUNCH" = "LECTURE", label?: string) => ({ number, start, end, kind, label: label ?? (kind === "LECTURE" ? `Period ${number}` : kind === "LUNCH" ? "Lunch" : "Short break") });
const GRID_60 = [t(1, "09:00", "10:00"), t(2, "10:00", "11:00"), t(3, "11:00", "11:15", "BREAK"), t(4, "11:15", "12:15"), t(5, "12:15", "13:15"), t(6, "13:15", "14:00", "LUNCH"), t(7, "14:00", "15:00"), t(8, "15:00", "16:00")];
const GRID_90 = [t(1, "10:00", "11:30"), t(2, "11:30", "11:45", "BREAK"), t(3, "11:45", "13:15"), t(4, "13:15", "14:00", "LUNCH"), t(5, "14:00", "15:30"), t(6, "15:30", "15:45", "BREAK"), t(7, "15:45", "17:15")];

type Pattern = "ANY" | "THEORY" | "PRACTICAL";
const cells = (days: number[], slots: number[], pattern: Pattern = "ANY") => days.flatMap((weekday) => slots.map((slotNumber) => ({ weekday, slotNumber, pattern })));

/** Working days, slot grid and weekly pattern per department: engineering departments run 60-minute periods, management 90-minute ones. */
const SCHEDULE: Record<DeptKey, { workingDays: number[]; lectureMinutes: number; slots: typeof GRID_60; weekly: ReturnType<typeof cells> }> = {
  CSE: { workingDays: [1, 2, 3, 4, 5, 6], lectureMinutes: 60, slots: GRID_60, weekly: [...cells([1, 2, 3, 4, 5], [1, 2, 4, 5, 7, 8]), ...cells([6], [1, 2, 4, 5])] },
  ECE: { workingDays: [1, 2, 3, 4, 5, 6], lectureMinutes: 60, slots: GRID_60, weekly: [...cells([1, 2, 3, 4, 5], [1, 2, 4, 5]), ...cells([1, 2, 4], [7, 8]), ...cells([3, 5], [7, 8], "PRACTICAL"), ...cells([6], [1, 2, 4, 5])] },
  ME: { workingDays: [1, 2, 3, 4, 5, 6], lectureMinutes: 60, slots: GRID_60, weekly: [...cells([1, 2, 3, 4, 5], [1, 2, 4, 5]), ...cells([1, 3, 5], [7, 8]), ...cells([2, 4], [7, 8], "PRACTICAL"), ...cells([6], [1, 2, 4, 5])] },
  MGT: { workingDays: [1, 2, 3, 4, 5], lectureMinutes: 90, slots: GRID_90, weekly: cells([1, 2, 3, 4, 5], [1, 3, 5, 7]) },
};

export interface TermContext {
  term: Term;
  /** Calendar id by `dept/semester`. */
  calendars: Map<string, { id: string; dept: DeptKey; semester: number }>;
}

const calendarKey = (dept: DeptKey, semester: number) => `${dept}/${semester}`;

async function ensureCalendar(manager: Actor, structure: Structure, term: Term, dept: DeptKey, semester: number, members: Studying[]) {
  const where = { departmentId_academicYear_semester: { departmentId: structure.deptId[dept], academicYear: term.academicYear, semester } };
  const found = await prisma.semesterCalendar.findUnique({ where, select: { id: true } });
  if (found) {
    existing("semester calendars");
    return found.id;
  }
  const spec = SCHEDULE[dept];
  const saturdayDepartment = spec.workingDays.includes(6);
  const view = await saveCalendar(
    manager,
    calendarSchema.parse({
      departmentId: structure.deptId[dept],
      academicYear: term.academicYear,
      semester,
      startDate: term.start,
      endDate: term.end,
      workingDays: spec.workingDays,
      lectureMinutes: spec.lectureMinutes,
      slots: spec.slots,
      weekly: spec.weekly,
      // Saturday-working departments have no compensatory Saturdays.
      holidays: term.breaks.filter((x) => !(saturdayDepartment && x.kind === "SPECIAL_WORKING")).map((x) => ({ name: x.name, kind: x.kind, startDate: x.start, endDate: x.end, followsWeekday: x.followsWeekday ?? null })),
      sectionIds: members.map((m) => structure.sectionId[m.cohort.key]),
    }),
  );
  // Teaching runs between the registration week and the last teaching day; the examination block after it stays on the calendar
  // but is outside the window the timetable is spread over.
  await saveSectionDates(manager, view.id, sectionDatesSchema.parse({ sectionIds: members.map((m) => structure.sectionId[m.cohort.key]), startDate: teachingStart(term), endDate: term.teachingEnd }));
  created("semester calendars");
  return view.id;
}

// ---- faculty for a subject: deterministic, balanced, and limited to staff who had joined the department ----
/** Gives each subject-and-batch to the faculty member with the lightest load so far (ties broken by a stable hash). */
export function allocateFaculty(dept: DeptKey, term: Term, items: { subjectKey: string; cohortKey: string }[]): Map<string, string> {
  const pool = facultyOf(dept, term.start);
  const load = new Map(pool.map((f) => [f.local, 0]));
  const out = new Map<string, string>();
  for (const item of items) {
    const key = `${item.subjectKey}|${item.cohortKey}`;
    const [best] = [...pool].sort((a, b) => load.get(a.local)! - load.get(b.local)! || (hashSeed(`${key}-${a.local}`) % 1000) - (hashSeed(`${key}-${b.local}`) % 1000));
    load.set(best.local, load.get(best.local)! + 1);
    out.set(key, best.local);
  }
  return out;
}

const UNAVAILABILITY: { term: string; faculty: string; start: string; end: string; reason: string }[] = [
  { term: "2024-25/1", faculty: "faculty2.cse", start: "2024-10-09", end: "2024-10-10", reason: "Invigilation duty at the affiliating university" },
  { term: "2025-26/1", faculty: "faculty2.ece", start: "2025-10-06", end: "2025-10-08", reason: "Examiner duty at the university practical examinations" },
  { term: "2025-26/2", faculty: "faculty3.cse", start: "2026-03-09", end: "2026-03-13", reason: "Attending a faculty development programme" },
  { term: "2026-27/1", faculty: "faculty1.cse", start: "2026-10-14", end: "2026-10-15", reason: "Presenting a paper at a national conference" },
  { term: "2026-27/1", faculty: "faculty3.cse", start: "2026-11-30", end: "2026-12-04", reason: "Faculty development programme" },
  { term: "2026-27/1", faculty: "faculty3.me", start: "2026-12-28", end: "2027-01-02", reason: "Industry attachment programme" },
  { term: "2026-27/2", faculty: "faculty1.mgt", start: "2027-03-08", end: "2027-03-10", reason: "Conducting a management development programme" },
];

const ALERTS: { dept: DeptKey; attention: number; critical: number; cancellations: number; margin: number }[] = [
  { dept: "CSE", attention: 10, critical: 20, cancellations: 4, margin: 5 },
  { dept: "ECE", attention: 8, critical: 18, cancellations: 3, margin: 5 },
  { dept: "ME", attention: 12, critical: 25, cancellations: 4, margin: 7 },
  { dept: "MGT", attention: 10, critical: 22, cancellations: 3, margin: 5 },
];

export async function seedAlertConfigs(admin: Actor, structure: Structure): Promise<void> {
  for (const a of ALERTS) {
    if (await prisma.academicAlertConfig.count({ where: { departmentId: structure.deptId[a.dept] } })) {
      existing("alert thresholds");
      continue;
    }
    await attempt(`alert config ${a.dept}`, async () => {
      await saveAlertConfig(admin, alertConfigSchema.parse({ departmentId: structure.deptId[a.dept], attentionBehindPercent: a.attention, criticalBehindPercent: a.critical, criticalCancellations: a.cancellations, attendanceMarginPercent: a.margin }));
      created("alert thresholds");
    });
  }
}

/** Calendars, faculty assignments, section plans and the published timetable of every department for one term. */
export async function planTerm(admin: Actor, structure: Structure, subjectIds: Map<string, string>, rooms: RoomSet, term: Term, studying: Studying[]): Promise<TermContext> {
  const context: TermContext = { term, calendars: new Map() };
  const day = planningDay(term);
  const upcoming = day >= TODAY;
  // Part of the upcoming term is deliberately left for the user to do through the UI.
  const leaveUnplanned = (s: Studying, index: number) => upcoming && ((s.cohort.key === "MBA-2026-A" && index >= 2) || (s.cohort.key === "BTME-2025-A" && index === 3));

  const byDept = new Map<DeptKey, Studying[]>();
  for (const s of studying) byDept.set(s.dept, [...(byDept.get(s.dept) ?? []), s]);

  for (const [dept, inDept] of byDept) {
    const manager = await managerFor(dept, admin);
    const semesters = [...new Set(inDept.map((s) => s.semester))].sort((a, b) => a - b);
    const draftCalendar = upcoming && dept === "MGT";
    const teachers = allocateFaculty(dept, term, inDept.flatMap((s) => subjectsFor(s.cohort, s.semester).map((subject) => ({ subjectKey: subject.key, cohortKey: s.cohort.key }))));

    await atTime(day, 600, async () => {
      for (const unavailable of UNAVAILABILITY.filter((u) => u.term === term.key && u.faculty.endsWith(`.${dept.toLowerCase()}`))) {
        const faculty = await actorFor(email(unavailable.faculty));
        const present = await prisma.facultyUnavailability.count({ where: { facultyId: faculty.userId, startDate: new Date(`${unavailable.start}T00:00:00.000Z`) } });
        if (present) continue;
        await attempt(`unavailability ${unavailable.faculty}`, async () => {
          await saveFacultyUnavailability(manager, facultyUnavailabilitySchema.parse({ facultyId: faculty.userId, startDate: unavailable.start, endDate: unavailable.end, reason: unavailable.reason }));
          created("faculty unavailability");
        });
      }

      for (const semester of semesters) {
        const members = inDept.filter((s) => s.semester === semester);
        const calendarId = await attempt(`calendar ${term.key} ${dept}/${semester}`, () => ensureCalendar(manager, structure, term, dept, semester, members));
        if (!calendarId) continue;
        context.calendars.set(calendarKey(dept, semester), { id: calendarId, dept, semester });

        for (const s of members) {
          const sectionId = structure.sectionId[s.cohort.key];
          const sameDept = inDept.map((x) => x.cohort.key);
          const roomIndex = sameDept.indexOf(s.cohort.key);
          const theoryRoomId = rooms.classrooms[dept][roomIndex % rooms.classrooms[dept].length];
          const labs = rooms.labs[dept];
          const practicalRoomId = labs[hashSeed(s.cohort.key) % labs.length];
          for (const [index, subject] of subjectsFor(s.cohort, s.semester).entries()) {
            const subjectId = subjectIds.get(subject.key);
            if (!subjectId) continue;
            const facultyLocal = teachers.get(`${subject.key}|${s.cohort.key}`)!;
            const faculty = await actorFor(email(facultyLocal));

            if (!(await prisma.facultySubjectAssignment.findFirst({ where: { facultyId: faculty.userId, subjectId, sectionId, academicYear: term.academicYear }, select: { id: true } }))) {
              await attempt(`assignment ${subject.code}/${s.cohort.key}`, async () => {
                await assignFaculty(admin, assignmentSchema.parse({ facultyId: faculty.userId, subjectId, sectionId, academicYear: term.academicYear }));
                created("faculty assignments");
              });
            } else existing("faculty assignments");

            // Faculty are assigned but the plan is left for the user to create in the UI.
            if (leaveUnplanned(s, index)) continue;
            if (await prisma.subjectLecturePlan.findUnique({ where: { subjectId_sectionId_academicYear: { subjectId, sectionId, academicYear: term.academicYear } }, select: { id: true } })) {
              existing("lecture plans");
              continue;
            }
            const version = await prisma.lecturePlanVersion.findFirst({ where: { subjectId, status: "PUBLISHED" }, select: { id: true } });
            await attempt(`plan ${subject.code}/${s.cohort.key}`, async () => {
              await createPlan(manager, planSchema.parse({ subjectId, sectionId, academicYear: term.academicYear, semester: s.semester, facultyId: faculty.userId, theoryRoomId, practicalRoomId, versionId: version?.id ?? null }));
              created("lecture plans");
            });
          }
        }
        if (draftCalendar && (await prisma.semesterCalendar.count({ where: { id: calendarId, status: "ACTIVE" } }))) await attempt(`calendar status ${dept}/${semester}`, () => setCalendarStatus(manager, calendarId, "DRAFT"));
      }
    });

    // Timetable: one published generation per calendar, written on the planning day (before the term starts).
    for (const semester of semesters) {
      const calendar = context.calendars.get(calendarKey(dept, semester));
      if (!calendar || draftCalendar) continue;
      const open = await prisma.subjectLecturePlan.findMany({ where: { academicYear: term.academicYear, semester, subject: { departmentId: structure.deptId[dept] }, lectures: { none: {} } }, select: { id: true } });
      if (!open.length || (await prisma.timetableGeneration.count({ where: { calendarId: calendar.id, status: "DRAFT" } }))) continue;
      // The ECE draft of the upcoming term stays a preview so the publish step can be exercised in the UI.
      const keepAsDraft = upcoming && dept === "ECE" && semester === Math.max(...semesters);
      await attempt(`timetable ${term.key} ${dept}/${semester}`, () =>
        atTime(addDays(day, 1), 660, async () => {
          const draft = await generateDraft(manager, { calendarId: calendar.id, softPreferences: true });
          if (keepAsDraft) return created("timetable drafts");
          const result = await publishDraft(manager, draft.id, { acknowledgeUnscheduled: true });
          created("scheduled classes", result.published);
          created("published timetables");
        }),
      );
    }
  }
  log(`  ${term.key}: planned`);
  return context;
}

/** Calendars of a finished term are locked, as an institution does once results are declared; only an administrator can reopen them. */
export async function lockFinishedTerm(admin: Actor, context: TermContext): Promise<void> {
  const { term } = context;
  if (term.end >= TODAY) return;
  for (const calendar of context.calendars.values()) {
    if (!(await prisma.semesterCalendar.count({ where: { id: calendar.id, status: "ACTIVE" } }))) continue;
    await attempt(`lock calendar ${term.key} ${calendar.dept}/${calendar.semester}`, () => atTime(addDays(term.end, 14), 600, async () => {
      await setCalendarStatus(admin, calendar.id, "LOCKED");
      created("locked calendars");
    }));
  }
}
