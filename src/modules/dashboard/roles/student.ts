import type { Actor } from "@/lib/permissions/types";
import { getStudentAcademicRecord } from "@/modules/academics";
import { getStudentAttendance } from "@/modules/attendance";
import { ACHIEVEMENT_CATEGORY_LABELS, achievementListSchema, listAchievements, listUpcomingEvents, VERIFICATION_STATUS_LABELS } from "@/modules/events";
import { getStudentPlacements, PLACEMENT_STATUS_LABELS } from "@/modules/placements";
import { getProfileCompletion, getStudentTimeline } from "@/modules/students";
import type { AchievementView } from "@/modules/events";
import type { ActionItem, CalendarEntry, ListItem, Metric, QuickAction, RoleBuild, Tone, Widget } from "../shared";
import { addDaysIso, guard, pct, plural, shortDate, todayIso } from "../util";

const STATUS_TONE: Record<AchievementView["status"], Tone> = {
  PENDING_VERIFICATION: "info",
  UNDER_REVIEW: "info",
  CORRECTION_REQUESTED: "warning",
  APPROVED: "success",
  REJECTED: "error",
};
const OPEN_STATUSES: AchievementView["status"][] = ["PENDING_VERIFICATION", "UNDER_REVIEW"];
const PLACEMENT_TONE = { PENDING: "info", VERIFIED: "success", REJECTED: "error", CORRECTION_REQUESTED: "warning" } as const;

const isoOf = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Student dashboard: only the signed-in student's own records, read through the same scoped services as their
 * profile pages. Disciplinary / conduct information is never read. Student-visible timeline is a whitelist of
 * profile events.
 */
export async function buildStudent(actor: Actor): Promise<RoleBuild> {
  const id = actor.userId;
  const today = todayIso();
  const [completion, attendance, academic, achievements, events, placements, timeline] = await Promise.all([
    guard(() => getProfileCompletion(actor, id)),
    guard(() => getStudentAttendance(actor, id)),
    guard(() => getStudentAcademicRecord(actor, id)),
    guard(() => listAchievements(actor, achievementListSchema.parse({ studentId: id, pageSize: 100 }))),
    guard(() => listUpcomingEvents(actor, 10)),
    guard(() => getStudentPlacements(actor, id)),
    guard(() => getStudentTimeline(actor, id)),
  ]);

  const profileHref = `/students/${id}`;
  const own = achievements?.items ?? [];
  const approved = own.filter((a) => a.status === "APPROVED");
  const awaiting = own.filter((a) => OPEN_STATUSES.includes(a.status));
  const needsCorrection = own.filter((a) => a.status === "CORRECTION_REQUESTED");

  const latestSemester = attendance?.semesters.reduce<(typeof attendance.semesters)[number] | null>((best, s) => (!best || s.semester > best.semester ? s : best), null) ?? null;
  const belowSubjects = latestSemester?.subjects.filter((s) => s.status === "BELOW_THRESHOLD") ?? [];
  const overview = academic?.overview;
  const latestBlock = academic?.semesters.reduce<(typeof academic.semesters)[number] | null>((best, s) => (!best || s.semester > best.semester ? s : best), null) ?? null;

  const metrics: Metric[] = [];
  if (latestSemester) {
    metrics.push({
      key: "attendance",
      label: "Attendance",
      value: pct(latestSemester.percent),
      context: `Semester ${latestSemester.semester}${latestSemester.threshold !== null ? ` · required ${latestSemester.threshold}%` : ""}`,
      href: `/attendance/students/${id}`,
      tone: latestSemester.status === "BELOW_THRESHOLD" ? "warning" : latestSemester.status === "ELIGIBLE" ? "success" : "neutral",
    });
  }
  if (overview) {
    metrics.push({
      key: "cgpa",
      label: "CGPA",
      value: overview.cgpa === null ? "—" : overview.cgpa.toFixed(2),
      context: overview.latestSgpa === null ? "No published results" : `Latest SGPA ${overview.latestSgpa.toFixed(2)}${latestBlock ? ` · Sem ${latestBlock.semester}` : ""}`,
      href: `/academics/students/${id}`,
    });
    metrics.push({
      key: "backlogs",
      label: "Active backlogs",
      value: String(overview.activeBacklogs),
      context: overview.activeBacklogs ? "Subjects to clear" : "None pending",
      href: `/academics/students/${id}`,
      tone: overview.activeBacklogs ? "error" : "success",
    });
  }
  if (achievements) {
    metrics.push({
      key: "achievements",
      label: "Verified achievements",
      value: String(approved.length),
      context: awaiting.length ? `${awaiting.length} awaiting verification` : "None awaiting verification",
      href: "/events/my-achievements",
    });
  }
  if (completion) {
    metrics.push({
      key: "profile",
      label: "Profile completion",
      value: `${completion.percent}%`,
      context: `${completion.completed} of ${completion.total} details`,
      href: profileHref,
      tone: completion.percent === 100 ? "success" : "warning",
    });
  }

  const actions: ActionItem[] = [];
  if (needsCorrection.length) {
    actions.push({
      key: "achievement-correction",
      title: "Update achievements sent back",
      detail: needsCorrection.map((a) => a.title).slice(0, 2).join(", "),
      count: needsCorrection.length,
      priority: 1,
      href: `/events/achievements/${needsCorrection[0].id}`,
      cta: "Fix and resubmit",
    });
  }
  if (belowSubjects.length) {
    actions.push({
      key: "attendance-below",
      title: "Attendance below requirement",
      detail: belowSubjects.map((s) => s.subjectCode).join(", "),
      count: belowSubjects.length,
      priority: 1,
      href: `/attendance/students/${id}`,
      cta: "View attendance",
    });
  }
  if (overview && overview.activeBacklogs > 0) {
    actions.push({ key: "backlogs", title: "Clear pending backlogs", count: overview.activeBacklogs, priority: 2, href: `/academics/students/${id}`, cta: "View results" });
  }
  if (completion && completion.percent < 100) {
    const missing = completion.items.filter((i) => !i.done);
    actions.push({ key: "profile-incomplete", title: "Complete your profile", detail: missing.map((i) => i.label).slice(0, 3).join(", "), count: missing.length, priority: 2, href: profileHref, cta: "Update details" });
  }
  const rejectedPlacements = placements?.records.filter((r) => r.verificationStatus === "CORRECTION_REQUESTED") ?? [];
  if (rejectedPlacements.length) {
    actions.push({ key: "placement-correction", title: "Placement record needs correction", count: rejectedPlacements.length, priority: 2, href: profileHref, cta: "View record" });
  }

  const widgets: Widget[] = [];
  if (latestSemester && latestSemester.subjects.length) {
    widgets.push({
      key: "subject-attendance",
      title: "Subject-wise attendance",
      description: `Semester ${latestSemester.semester} · submitted attendance only`,
      href: `/attendance/students/${id}`,
      width: "half",
      body: {
        kind: "bars",
        rows: [...latestSemester.subjects]
          .sort((a, b) => (a.percent ?? 101) - (b.percent ?? 101))
          .map((s) => ({
            key: s.subjectId,
            label: `${s.subjectCode} · ${s.subjectName}`,
            value: s.percent ?? 0,
            max: 100,
            display: s.percent === null ? "No classes yet" : `${s.percent.toFixed(0)}% (${s.attended}/${s.conducted})`,
            tone: s.status === "BELOW_THRESHOLD" ? "warning" : s.status === "ELIGIBLE" ? "success" : "neutral",
          })),
        empty: "No attendance recorded yet.",
      },
    });
  }
  if (latestBlock) {
    widgets.push({
      key: "results",
      title: "Latest results",
      description: `Semester ${latestBlock.semester}${latestBlock.sgpa !== null ? ` · SGPA ${latestBlock.sgpa.toFixed(2)}` : ""}${overview?.cgpa != null ? ` · CGPA ${overview.cgpa.toFixed(2)}` : ""}`,
      href: `/academics/students/${id}`,
      width: "half",
      body: {
        kind: "table",
        columns: [
          { key: "subject", label: "Subject", sortable: true },
          { key: "grade", label: "Grade", sortable: true },
          { key: "outcome", label: "Result", align: "right", sortable: true },
        ],
        rows: latestBlock.results.map((r) => ({
          id: r.id,
          cells: { subject: `${r.subjectCode} · ${r.subjectName}`, grade: r.grade, outcome: { text: r.outcome === "PASS" ? "Pass" : "Backlog", tone: r.outcome === "PASS" ? "success" : "error" } },
        })),
        empty: "No published results yet.",
      },
    });
  } else if (academic) {
    widgets.push({ key: "results", title: "Latest results", href: `/academics/students/${id}`, width: "half", body: { kind: "list", items: [], empty: "No published results yet." } });
  }
  if (completion && completion.percent < 100) {
    widgets.push({
      key: "profile-checklist",
      title: "Profile checklist",
      href: profileHref,
      width: "third",
      body: {
        kind: "list",
        items: completion.items.map((i) => ({ id: i.key, title: i.label, badge: { label: i.done ? "Done" : "Missing", tone: i.done ? ("success" as const) : ("warning" as const) }, href: i.done ? undefined : profileHref })),
        empty: "",
      },
    });
  }
  if (achievements) {
    const rank = (a: AchievementView) => (a.status === "CORRECTION_REQUESTED" ? 0 : OPEN_STATUSES.includes(a.status) ? 1 : a.status === "APPROVED" ? 2 : 3);
    const items: ListItem[] = [...own]
      .sort((a, b) => rank(a) - rank(b) || b.achievementDate.getTime() - a.achievementDate.getTime())
      .slice(0, 6)
      .map((a) => ({
        id: a.id,
        title: a.title,
        subtitle: `${ACHIEVEMENT_CATEGORY_LABELS[a.category]} · ${shortDate(isoOf(a.achievementDate))}`,
        badge: { label: VERIFICATION_STATUS_LABELS[a.status], tone: STATUS_TONE[a.status] },
        href: `/events/achievements/${a.id}`,
      }));
    widgets.push({
      key: "achievements",
      title: "Achievements",
      description: `${approved.length} verified · ${awaiting.length} pending verification`,
      href: "/events/my-achievements",
      width: "half",
      body: { kind: "list", items, empty: "No achievements submitted yet. Submit one to build your record." },
    });
  }
  if (events) {
    const entries: CalendarEntry[] = events.flatMap((e) => {
      const start = isoOf(e.startDate);
      const end = isoOf(e.endDate);
      const days: string[] = [];
      for (let d = start < today ? today : start; d <= end && days.length < 7; d = addDaysIso(d, 1)) days.push(d);
      return days.map((date) => ({ date, id: `${e.id}:${date}`, title: e.name, subtitle: e.venue ?? e.organizer, href: `/events/list/${e.id}` }));
    });
    widgets.push({
      key: "events",
      title: "Upcoming events",
      description: events.length ? `${plural(events.length, "event")} ahead` : undefined,
      href: "/events/list",
      width: "half",
      body: { kind: "calendar", entries, month: (events[0] ? (isoOf(events[0].startDate) < today ? today : isoOf(events[0].startDate)) : today).slice(0, 7), empty: "No upcoming events." },
    });
  }
  if (placements && placements.records.length) {
    widgets.push({
      key: "placement",
      title: "Placement status",
      href: profileHref,
      width: "half",
      body: {
        kind: "list",
        items: placements.records.slice(0, 4).map((r) => ({
          id: r.id,
          title: `${r.companyName} · ${r.designation}`,
          subtitle: `${PLACEMENT_STATUS_LABELS[r.status]} · offer year ${r.offerYear}`,
          badge: { label: r.verificationStatus === "VERIFIED" ? "Verified" : r.verificationStatus === "PENDING" ? "Pending verification" : r.verificationStatus === "REJECTED" ? "Rejected" : "Correction requested", tone: PLACEMENT_TONE[r.verificationStatus] },
        })),
        empty: "",
      },
    });
  }
  if (timeline) {
    widgets.push({
      key: "activity",
      title: "Recent profile activity",
      width: "half",
      body: { kind: "timeline", items: timeline.slice(0, 6).map((t) => ({ id: t.id, title: t.title, detail: t.description, at: t.at.toISOString() })), empty: "No profile activity yet." },
    });
  }

  const quickActions: QuickAction[] = [
    { key: "profile", label: "View profile", href: profileHref, icon: "user" },
    { key: "submit-achievement", label: "Submit achievement", href: "/events/submit", icon: "trophy" },
    { key: "update-info", label: "Update personal information", href: profileHref, icon: "file-text" },
    { key: "academics", label: "Academic records", href: `/academics/students/${id}`, icon: "graduation-cap" },
  ];

  return {
    context: [overview ? [overview.student.program, overview.student.section && `Section ${overview.student.section}`, overview.student.currentSemester && `Semester ${overview.student.currentSemester}`].filter(Boolean).join(" · ") : "Student", overview?.student.institutionalId ?? ""].filter(Boolean),
    metrics,
    actions,
    quickActions,
    widgets,
  };
}
