import { cancelLecture, completeLecture, createExtraClass, extraClassSchema, markNotConducted, reportLectureIssue, rescheduleLecture, restoreLecture, suggestSlot } from "@/modules/academic-operations";
import { correctRecord, correctionSchema, createSession, markSchema, sessionInputSchema, submitSession } from "@/modules/attendance";
import type { Actor } from "@/lib/permissions/types";
import { COHORTS, type DeptKey, type StudentDef } from "./catalog";
import { cohortStudents } from "./academics";
import { managerFor, type TermContext } from "./academic-operations";
import type { Structure } from "./structure";
import { actorFor, addDays, atTime, attempt, created, hashSeed, nowMinutesIst, prisma, rng, TODAY } from "./runtime";

/**
 * Plays a term forward day by day. Each class is handled the way it would be in real use, through the same services the UI
 * calls and under the clock of the day it happened: most classes are completed by their faculty with the subtopics taught,
 * some are rescheduled or cancelled by the coordinator, and some are not conducted. How a faculty member keeps pace is
 * decided by a deterministic profile, so some are ahead, some on schedule and some behind.
 */
type Profile = "AHEAD" | "ON_TRACK" | "BEHIND";
const FACULTY_PROFILE: Record<string, Profile | "MIXED"> = {
  "faculty1.cse": "MIXED", "faculty2.cse": "ON_TRACK", "faculty3.cse": "BEHIND", "faculty4.cse": "AHEAD", "faculty5.cse": "ON_TRACK", "faculty6.cse": "ON_TRACK", "faculty7.cse": "ON_TRACK", "faculty8.cse": "AHEAD",
  "faculty1.ece": "ON_TRACK", "faculty2.ece": "BEHIND", "faculty3.ece": "ON_TRACK", "faculty4.ece": "ON_TRACK",
  "faculty1.me": "AHEAD", "faculty2.me": "ON_TRACK", "faculty3.me": "BEHIND", "faculty4.me": "ON_TRACK",
  "faculty1.mgt": "ON_TRACK", "faculty2.mgt": "AHEAD", "faculty3.mgt": "BEHIND", "faculty4.mgt": "ON_TRACK",
};
const profileOf = (facultyLocal: string, planKey: string): Profile => {
  const base = FACULTY_PROFILE[facultyLocal] ?? "ON_TRACK";
  return base === "MIXED" ? (["AHEAD", "ON_TRACK", "BEHIND", "ON_TRACK"] as const)[hashSeed(planKey) % 4] : base;
};

/** Terms for which attendance is recorded alongside the lectures, and how many sessions per subject (as before the timeline was added). */
const ATTENDANCE_SESSIONS: Record<string, number> = { "2025-26/2": 5, "2026-27/1": 10 };

const RESCHEDULE_REASONS = ["Faculty on official duty", "Guest lecture scheduled for the section", "Room under maintenance", "Faculty unwell", "Department seminar in the allotted period", "Laboratory equipment servicing"];
const CANCEL_REASONS = ["Faculty on medical leave", "Unplanned campus event", "Power outage in the block", "Faculty representing the institution at an external event"];
const NOT_CONDUCTED_REASONS = ["Faculty on leave", "Class could not be held; the section was at a placement drive", "Held up at an examination meeting", "Student representatives requested the period for the sports meet practice"];
const REMARKS = ["Covered with a live demonstration", "Doubts cleared at the end of the class", "Assignment given for the next class", "Short quiz conducted", "Class discussion on a recent industry example"];

interface SubRow {
  id: string;
  type: "THEORY" | "PRACTICAL";
  taught: boolean;
}

interface PlanState {
  planId: string;
  key: string;
  subjectId: string;
  sectionId: string;
  cohortKey: string;
  semester: number;
  academicYear: string;
  dept: DeptKey;
  facultyLocal: string;
  faculty: Actor;
  manager: Actor;
  profile: Profile;
  subs: SubRow[];
  groupSize: Map<number, number>;
  plannedCount: number;
  completed: number;
  attendance: number;
  extras: number;
}

export class TeachingSimulation {
  private states = new Map<string, PlanState>();
  private corrections = 0;
  private readonly cohortOfSection = new Map<string, string>();
  private members = new Map<string, { id: string; def: StudentDef }[]>();

  constructor(
    private readonly admin: Actor,
    private readonly structure: Structure,
    private readonly students: StudentDef[],
  ) {
    for (const [key, id] of Object.entries(structure.sectionId)) this.cohortOfSection.set(id, key);
  }

  private async membersOf(sectionId: string) {
    const cached = this.members.get(sectionId);
    if (cached) return cached;
    const cohort = COHORTS.find((c) => c.key === this.cohortOfSection.get(sectionId))!;
    const rows = await cohortStudents(cohort, this.students);
    this.members.set(sectionId, rows);
    return rows;
  }

  private async state(planId: string, deptOfPlan: DeptKey): Promise<PlanState> {
    const hit = this.states.get(planId);
    if (hit) return hit;
    const plan = await prisma.subjectLecturePlan.findUniqueOrThrow({
      where: { id: planId },
      include: {
        subject: { select: { code: true } },
        teachingSubtopics: { orderBy: [{ plannedSession: { sequence: "asc" } }, { sequence: "asc" }], select: { id: true, type: true, archivedAt: true, plannedSession: { select: { sequence: true } }, progress: { where: { voidedAt: null, isFinal: true }, select: { id: true } } } },
        sessions: { select: { id: true } },
      },
    });
    const facultyUser = await prisma.user.findUniqueOrThrow({ where: { id: plan.facultyId }, select: { email: true } });
    const facultyLocal = facultyUser.email.split("@")[0];
    const groupSize = new Map<number, number>();
    for (const sub of plan.teachingSubtopics) groupSize.set(sub.plannedSession?.sequence ?? 0, (groupSize.get(sub.plannedSession?.sequence ?? 0) ?? 0) + 1);
    const key = `${plan.subject.code}/${this.cohortOfSection.get(plan.sectionId)}/${plan.academicYear}`;
    const state: PlanState = {
      planId,
      key,
      subjectId: plan.subjectId,
      sectionId: plan.sectionId,
      cohortKey: this.cohortOfSection.get(plan.sectionId) ?? "",
      semester: plan.semester,
      academicYear: plan.academicYear,
      dept: deptOfPlan,
      facultyLocal,
      faculty: await actorFor(facultyUser.email),
      manager: await managerFor(deptOfPlan, this.admin),
      profile: profileOf(facultyLocal, key),
      subs: plan.teachingSubtopics.filter((s) => !s.archivedAt).map((s) => ({ id: s.id, type: s.type, taught: s.progress.length > 0 })),
      groupSize,
      plannedCount: plan.sessions.length,
      completed: await prisma.lectureSession.count({ where: { planId, status: "COMPLETED" } }),
      attendance: await prisma.lectureSession.count({ where: { planId, attendanceSessionId: { not: null } } }),
      extras: await prisma.lectureSession.count({ where: { planId, kind: "EXTRA" } }),
    };
    this.states.set(planId, state);
    return state;
  }

  async run(ctx: TermContext): Promise<void> {
    const { term } = ctx;
    const upTo = term.end < TODAY ? term.end : TODAY;
    if (term.start > upTo) return;
    const calendarIds = [...ctx.calendars.values()].map((c) => c.id);
    const deptOfCalendar = new Map([...ctx.calendars.values()].map((c) => [c.id, c.dept]));
    const current = term.start <= TODAY && TODAY <= term.end;
    const skipped = new Set<string>();
    const toDbDate = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

    for (;;) {
      const next = await prisma.lectureSession.findFirst({ where: { calendarId: { in: calendarIds }, status: "SCHEDULED", date: { lte: toDbDate(upTo) }, id: { notIn: [...skipped] } }, orderBy: [{ date: "asc" }], select: { date: true } });
      if (!next) break;
      const day = next.date.toISOString().slice(0, 10);
      const lectures = await prisma.lectureSession.findMany({
        where: { calendarId: { in: calendarIds }, status: "SCHEDULED", date: next.date, id: { notIn: [...skipped] } },
        orderBy: [{ startMinutes: "asc" }],
        include: { plannedSession: { select: { sequence: true } }, slot: { select: { number: true } } },
      });
      for (const lecture of lectures) {
        const handled = await attempt(`lecture ${lecture.id} ${day}`, () => this.handle(lecture, day, current, deptOfCalendar.get(lecture.calendarId)!, skipped));
        if (handled === undefined) skipped.add(lecture.id);
      }
    }
  }

  private async handle(lecture: LectureRow, day: string, current: boolean, dept: DeptKey, skipped: Set<string>): Promise<true> {
    if (!lecture.planId) {
      skipped.add(lecture.id);
      return true;
    }
    const state = await this.state(lecture.planId, dept);
    const seq = lecture.plannedSession?.sequence ?? 0;
    // How many lectures the planned session has had so far: a replacement made after a cancellation is a later attempt, so the same
    // dice are not thrown twice (and a class is never cancelled again and again).
    const attemptNo = lecture.plannedSessionId ? await prisma.lectureSession.count({ where: { plannedSessionId: lecture.plannedSessionId, createdAt: { lt: lecture.createdAt } } }) : 0;
    const touches = await prisma.lectureChange.count({ where: { sessionId: lecture.id, action: { in: ["RESCHEDULED", "CANCELLED", "RESTORED"] } } });
    const decide = rng(hashSeed(`${state.key}|${seq}|${lecture.kind}|${touches}|${attemptNo}`));
    const r = decide();
    const left = decide();

    // Leave the most recent classes unmarked (and, for a faculty member who is behind, a couple of weeks of them).
    if (current) {
      const todayLater = day === TODAY && lecture.endMinutes > nowMinutesIst();
      const recent = day >= addDays(TODAY, -1);
      const lagging = state.profile === "BEHIND" && day >= addDays(TODAY, -14);
      if (todayLater || ((recent || lagging) && left < 0.5 && lecture.kind === "BASELINE")) {
        skipped.add(lecture.id);
        return true;
      }
    }

    if (lecture.kind === "EXTRA") {
      await this.complete(lecture, state, day, 0);
      return true;
    }

    // In finished terms only a faculty member who was behind has classes left unconducted or cancelled; everyone else's disruptions
    // were rescheduled, because a lecture that cannot be moved between its neighbours cannot be made up later.
    const profileRates = { ON_TRACK: { reschedule: 0.05, notConducted: 0.01, cancel: 0.012 }, AHEAD: { reschedule: 0.03, notConducted: 0.005, cancel: 0.01 }, BEHIND: { reschedule: 0.08, notConducted: current ? 0.17 : 0.05, cancel: current ? 0.06 : 0.03 } }[state.profile];
    const rates = current || state.profile === "BEHIND" ? profileRates : { ...profileRates, reschedule: profileRates.reschedule + profileRates.notConducted + profileRates.cancel, notConducted: 0, cancel: 0 };
    const canMove = touches === 0 && attemptNo === 0;
    // Finished terms have most disruptions resolved by the end of the term; the running one still has open items.
    const makeUpRate = current ? (state.profile === "BEHIND" ? 0.35 : 0.8) : state.profile === "BEHIND" ? 0.85 : 0.97;
    const restoreRate = current ? 0.65 : 0.95;
    const pick = (list: string[]) => list[hashSeed(`${state.key}|${seq}|${list.length}`) % list.length];

    if (canMove && r < rates.notConducted) {
      await atTime(day, 600, () => markNotConducted(state.faculty, lecture.id, { reason: pick(NOT_CONDUCTED_REASONS) }));
      created("lectures not conducted");
      // The coordinator usually arranges a make-up class; a faculty member who is behind gets fewer, and may add a catch-up class.
      const madeUp = await atTime(day, 660, async () => {
        if (decide() >= makeUpRate) return false;
        const slot = await suggestSlot(state.manager, lecture.id);
        if (!slot || (slot.date === day && slot.slotId === lecture.slotId)) return false;
        await restoreLecture(state.manager, lecture.id, { reason: "Make-up class arranged", date: slot.date, slotId: slot.slotId });
        created("make-up classes");
        return true;
      });
      if (!madeUp && state.profile === "BEHIND" && state.extras < 2 && decide() < 0.5) await this.catchUp(lecture, state, day);
      return true;
    }
    if (canMove && r < rates.notConducted + rates.cancel) {
      // Cancelled by the coordinator; most are then put back in a later slot (restore), the rest stay pending.
      await atTime(day, 480, async () => {
        await cancelLecture(state.manager, lecture.id, { reason: pick(CANCEL_REASONS), resolution: "LEAVE" });
        if (decide() < restoreRate) {
          const slot = await suggestSlot(state.manager, lecture.id);
          if (slot && (slot.date !== day || slot.slotId !== lecture.slotId)) {
            await restoreLecture(state.manager, lecture.id, { reason: "Replacement class arranged", date: slot.date, slotId: slot.slotId });
            created("cancelled lectures restored");
          }
        }
      });
      created("lectures cancelled");
      return true;
    }
    if (canMove && r < rates.notConducted + rates.cancel + rates.reschedule) {
      const moved = await atTime(day, 480, async () => {
        const slot = await suggestSlot(state.manager, lecture.id);
        if (!slot) return false;
        await rescheduleLecture(state.manager, lecture.id, { date: slot.date, slotId: slot.slotId, reason: pick(RESCHEDULE_REASONS) });
        return true;
      });
      if (moved) {
        created("lectures rescheduled");
        return true;
      }
    }
    // A class marked "not conducted" by mistake and put back by its faculty member, before it is completed.
    if (canMove && state.profile !== "BEHIND" && decide() < 0.012) {
      await atTime(day, 560, async () => {
        await markNotConducted(state.faculty, lecture.id, { reason: "Marked in error" });
        await restoreLecture(state.faculty, lecture.id, { reason: "The class was held; marked as not conducted by mistake" });
      });
    }
    const bonus = state.profile === "AHEAD" && lecture.rescheduleCount === 0 && seq % 2 === 0 ? 1 : 0;
    await this.complete(lecture, state, day, bonus);
    if (state.profile === "AHEAD" && state.extras < 2 && decide() < 0.03) await this.doubtClass(lecture, state, day);
    return true;
  }

  private async complete(lecture: LectureRow, state: PlanState, day: string, bonus: number): Promise<void> {
    const planned = state.groupSize.get(lecture.plannedSession?.sequence ?? 0) ?? 1;
    const pending = state.subs.filter((s) => !s.taught && s.type === lecture.type).slice(0, (lecture.kind === "EXTRA" ? 1 : planned) + bonus);
    const decide = rng(hashSeed(`${state.key}|${lecture.id}|remarks`));
    const remarks = decide() < 0.22 ? REMARKS[Math.floor(decide() * REMARKS.length)] : undefined;
    const attendanceSessionId = await this.markAttendance(lecture, state, day);
    await atTime(day, Math.min(lecture.endMinutes + 5, 1380), async () => {
      await completeLecture(state.faculty, lecture.id, {
        actualDate: day,
        remarks,
        attendanceSessionId,
        ...(pending.length ? { taughtSubtopics: pending.map((p) => ({ id: p.id })) } : { noSyllabusTopic: true, actualTopic: "Revision and doubt clearing" }),
      });
      if (decide() < 0.02) await reportLectureIssue(state.faculty, lecture.id, "The projector failed during the class; the topic was completed on the whiteboard");
    });
    for (const p of pending) p.taught = true;
    state.completed++;
    created("lectures completed");
  }

  /** Attendance is taken in the class itself, so the attendance session and the lecture reference each other. */
  private async markAttendance(lecture: LectureRow, state: PlanState, day: string): Promise<string | undefined> {
    const cap = ATTENDANCE_SESSIONS[`${state.academicYear}/${state.semester % 2 === 1 ? 1 : 2}`] ?? 0;
    if (!cap || state.attendance >= cap) return undefined;
    const step = Math.max(2, Math.round(state.plannedCount / cap));
    if ((state.completed + hashSeed(state.key)) % step !== 0) return undefined;
    // A graduated batch is no longer on attendance rosters.
    if (COHORTS.find((c) => c.key === state.cohortKey)?.currentSemester === null) return undefined;
    const members = await this.membersOf(state.sectionId);
    if (!members.length) return undefined;
    const subject = await prisma.subject.findUniqueOrThrow({ where: { id: state.subjectId }, select: { code: true } });
    const id = await attempt(`attendance ${state.key} ${day}`, () =>
      atTime(day, lecture.startMinutes + 45, async () => {
        const session = await createSession(state.faculty, sessionInputSchema.parse({ subjectId: state.subjectId, sectionId: state.sectionId, semester: state.semester, academicYear: state.academicYear, date: day, slot: lecture.slot.number, topic: `${subject.code} class` }));
        // Attendance follows each student's tendency through a low-discrepancy sequence, so a student's overall percentage
        // stays close to their profile even over a handful of sessions (a persona at risk is reliably at risk).
        const ordinal = state.attendance + 1;
        const marks = members.map((m) => {
          const offset = (hashSeed(`${m.def.institutionalId}-${subject.code}`) % 1000) / 1000;
          const prob = Math.min(0.99, Math.max(0.3, m.def.attendance + ((hashSeed(subject.code) % 9) - 4) / 100));
          const frac = (x: number) => x - Math.floor(x);
          const status =
            frac(ordinal * 0.6180339887 + offset) < prob
              ? frac(ordinal * 0.7548776662 + offset * 7) < 0.08 ? ("LATE" as const) : ("PRESENT" as const)
              : frac(ordinal * 0.5698402910 + offset * 3) < 0.15 ? ("EXCUSED" as const) : ("ABSENT" as const);
          return { studentId: m.id, status };
        });
        const view = await submitSession(state.faculty, session.id, markSchema.parse({ marks }));
        created("attendance sessions");
        created("attendance records", marks.length);
        state.attendance++;
        if (this.corrections < 8 && state.attendance === 4) {
          const absent = marks.find((m) => m.status === "ABSENT");
          if (absent) {
            await correctRecord(state.faculty, view.id, correctionSchema.parse({ studentId: absent.studentId, status: "EXCUSED", reason: "Medical certificate submitted after the session" }));
            this.corrections++;
            created("attendance corrections");
          }
        }
        return session.id;
      }),
    );
    return id;
  }

  private async catchUp(lecture: LectureRow, state: PlanState, day: string) {
    await this.extraClass(lecture, state, day, "Catch-up class for the lecture that could not be held");
  }

  private async doubtClass(lecture: LectureRow, state: PlanState, day: string) {
    await this.extraClass(lecture, state, day, "Doubt-clearing and problem-solving session before the internal assessment");
  }

  /** Extra classes go in the first free slot in the following week; they never count towards the required lectures. */
  private async extraClass(lecture: LectureRow, state: PlanState, day: string, reason: string) {
    const calendar = await prisma.semesterCalendar.findUniqueOrThrow({ where: { id: lecture.calendarId }, include: { slots: { where: { kind: "LECTURE" }, orderBy: { number: "desc" } }, weekly: true } });
    const topic = `${lecture.type === "PRACTICAL" ? "Practical revision" : "Revision"} class`;
    for (let offset = 1; offset <= 7; offset++) {
      const date = addDays(day, offset);
      const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
      if (!calendar.workingDays.includes(weekday)) continue;
      for (const slot of calendar.slots) {
        if (!calendar.weekly.some((w) => w.weekday === weekday && w.slotId === slot.id)) continue;
        try {
          await atTime(day, 700, () => createExtraClass(state.manager, extraClassSchema.parse({ subjectId: state.subjectId, sectionId: state.sectionId, academicYear: state.academicYear, type: lecture.type, topic, facultyId: state.faculty.userId, date, slotId: slot.id, reason })));
          state.extras++;
          created("extra classes");
          return;
        } catch {
          // The slot is taken or not allowed; try the next one.
        }
      }
    }
  }
}

type LectureRow = Awaited<ReturnType<typeof prisma.lectureSession.findMany<{ include: { plannedSession: { select: { sequence: true } }; slot: { select: { number: true } } } }>>>[number];
