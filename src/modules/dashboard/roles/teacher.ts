import type { Actor } from "@/lib/permissions/types";
import { getAttendanceAnalytics, getMySections, getTeacherClasses, CLASS_STATE_LABELS, type ClassAttendanceState, type TeacherClass } from "@/modules/attendance";
import { getTeacherProgressSummary } from "@/modules/academic-operations";
import type { ActionItem, CalendarEntry, ListItem, Metric, QuickAction, RoleBuild, Tone, Widget } from "../shared";
import { addDaysIso, clock, guard, pct, plural, shortDate, todayIso } from "../util";

const STATE_TONE: Record<ClassAttendanceState, Tone> = { DONE: "success", DRAFT: "warning", PENDING: "warning", MISSED: "error", UPCOMING: "neutral" };
const LOOKBACK_DAYS = 14;
const takeHref = (lectureId: string) => `/attendance/take/${lectureId}`;
const classTitle = (c: Pick<TeacherClass, "subjectCode" | "subjectName">) => `${c.subjectCode} · ${c.subjectName}`;

function monthBounds(today: string): { first: string; last: string } {
  const first = `${today.slice(0, 7)}-01`;
  const next = new Date(`${first}T00:00:00Z`);
  next.setUTCMonth(next.getUTCMonth() + 1);
  next.setUTCDate(0);
  return { first, last: next.toISOString().slice(0, 10) };
}

function classItem(c: TeacherClass): ListItem {
  const counts = c.state === "DONE" && c.present !== null && c.absent !== null ? ` · ${c.present} present, ${c.absent} absent` : "";
  return {
    id: c.lectureId,
    title: classTitle(c),
    subtitle: `${c.sectionName}${c.students !== null ? ` · ${plural(c.students, "student")}` : ""}${counts}`,
    meta: `${clock(c.startMinutes)}–${clock(c.endMinutes)}`,
    badge: { label: CLASS_STATE_LABELS[c.state], tone: STATE_TONE[c.state] },
    href: takeHref(c.lectureId),
  };
}

/**
 * Faculty dashboard. Every source is already limited to the teacher's own timetable and assigned subject-sections
 * (getTeacherClasses, getMySections and the TEACHER scope of attendance analytics); nothing institution-wide is read.
 * Attendance that is missing or still a draft is shown as work to do, never as absence.
 */
export async function buildTeacher(actor: Actor): Promise<RoleBuild> {
  const today = todayIso();
  const { first, last } = monthBounds(today);
  const from = [first, addDaysIso(today, -LOOKBACK_DAYS)].sort()[0];
  const to = [last, addDaysIso(today, 7)].sort().reverse()[0];

  const [classes, sections, analytics, progress] = await Promise.all([
    guard(() => getTeacherClasses(actor, { from, to })),
    guard(() => getMySections(actor)),
    guard(() => getAttendanceAnalytics(actor, {})),
    guard(() => getTeacherProgressSummary(actor, { windowDays: LOOKBACK_DAYS, take: 4 })),
  ]);

  const all = classes ?? [];
  const todays = all.filter((c) => c.date === today);
  const recent = all.filter((c) => c.date >= addDaysIso(today, -LOOKBACK_DAYS) && c.date <= today);
  const missed = recent.filter((c) => c.state === "MISSED");
  const pendingToday = todays.filter((c) => c.state === "PENDING");
  const drafts = recent.filter((c) => c.state === "DRAFT");
  const heldRecently = recent.filter((c) => c.state !== "UPCOMING");
  const submitted = heldRecently.filter((c) => c.state === "DONE").length;
  const upcoming = all.filter((c) => c.date > today && c.date <= addDaysIso(today, 7));

  const metrics: Metric[] = [];
  if (classes) {
    metrics.push({
      key: "today",
      label: "Today's classes",
      value: String(todays.length),
      context: todays.length ? `${todays.filter((c) => c.state === "DONE").length} done · ${pendingToday.length + todays.filter((c) => c.state === "DRAFT").length} waiting` : "Nothing scheduled",
      href: "/attendance",
    });
    metrics.push({
      key: "submission",
      label: "Attendance submitted",
      value: heldRecently.length ? `${submitted} of ${heldRecently.length}` : "—",
      context: `Classes held in the last ${LOOKBACK_DAYS} days`,
      href: "/attendance/history",
      tone: heldRecently.length && submitted < heldRecently.length ? "warning" : "success",
    });
  }
  if (analytics) {
    const weeklySpark = analytics.weekly.flatMap((w) => (w.percent === null ? [] : [w.percent]));
    metrics.push({
      key: "attendance",
      label: "Section attendance",
      value: pct(analytics.overall.percent),
      context: `${analytics.range.from.slice(5)} to ${analytics.range.to.slice(5)} · ${plural(analytics.overall.students, "student")}`,
      href: "/attendance/analytics",
      spark: weeklySpark.length >= 3 ? weeklySpark : undefined,
      tone: analytics.threshold.value !== null && analytics.overall.percent !== null && analytics.overall.percent < analytics.threshold.value ? "warning" : undefined,
    });
    metrics.push({
      key: "below-threshold",
      label: "Below attendance threshold",
      value: String(analytics.lowTotal),
      context: analytics.threshold.value !== null ? `Under ${analytics.threshold.value}% in your sections` : "No threshold configured",
      href: "/attendance/analytics",
      tone: analytics.lowTotal > 0 ? "warning" : "success",
    });
  }
  if (progress) {
    metrics.push({
      key: "progress",
      label: "Classes awaiting progress",
      value: String(progress.unrecordedTotal),
      context: `Held in the last ${progress.windowDays} days, topics not recorded`,
      href: progress.unrecorded[0] ? takeHref(progress.unrecorded[0].lectureId) : "/attendance",
      tone: progress.unrecordedTotal > 0 ? "warning" : "success",
    });
  }

  const actions: ActionItem[] = [];
  if (missed.length) {
    actions.push({
      key: "attendance-missed",
      title: "Attendance not taken",
      detail: `${plural(missed.length, "class", "classes")} held without submitted attendance`,
      count: missed.length,
      due: missed[0].date,
      overdue: true,
      priority: 1,
      href: takeHref(missed[0].lectureId),
      cta: "Take attendance",
    });
  }
  if (pendingToday.length) {
    actions.push({
      key: "attendance-today",
      title: "Take today's attendance",
      detail: pendingToday.map((c) => c.subjectCode).join(", "),
      count: pendingToday.length,
      due: today,
      priority: 1,
      href: takeHref(pendingToday[0].lectureId),
      cta: "Open class",
    });
  }
  if (drafts.length) {
    actions.push({
      key: "attendance-draft",
      title: "Submit draft attendance",
      detail: "Saved but not submitted; drafts are not counted as absences",
      count: drafts.length,
      due: drafts[0].date,
      overdue: drafts[0].date < today,
      priority: 2,
      href: takeHref(drafts[0].lectureId),
      cta: "Review and submit",
    });
  }
  if (progress && progress.unrecordedTotal > 0) {
    actions.push({
      key: "progress-unrecorded",
      title: "Record class progress",
      detail: "Held classes with no topics recorded",
      count: progress.unrecordedTotal,
      due: progress.unrecorded[0]?.date,
      overdue: false,
      priority: 2,
      href: takeHref(progress.unrecorded[0].lectureId),
      cta: "Record topics",
    });
  }
  if (analytics && analytics.lowTotal > 0) {
    actions.push({
      key: "low-attendance",
      title: "Students below attendance threshold",
      detail: "In your assigned sections",
      count: analytics.lowTotal,
      priority: 3,
      href: "/attendance/analytics",
      cta: "View analytics",
    });
  }

  const widgets: Widget[] = [];
  if (classes) {
    widgets.push({
      key: "today-classes",
      title: "Today's classes",
      description: `${shortDate(today)} · open a class to take attendance and record what was taught`,
      href: "/attendance",
      width: "half",
      body: { kind: "list", items: todays.map(classItem), empty: "No classes scheduled for today." },
    });
    const entries: CalendarEntry[] = all
      .filter((c) => c.date >= first && c.date <= last)
      .map((c) => ({ date: c.date, id: c.lectureId, title: classTitle(c), subtitle: `${c.sectionName} · ${clock(c.startMinutes)}`, badge: { label: CLASS_STATE_LABELS[c.state], tone: STATE_TONE[c.state] }, href: takeHref(c.lectureId) }));
    widgets.push({
      key: "calendar",
      title: "Teaching calendar",
      description: "Your classes this month; select a day to see them",
      href: "/attendance",
      width: "half",
      body: { kind: "calendar", entries, month: today.slice(0, 7), empty: "No classes this month." },
    });
  }
  if (analytics) {
    widgets.push({
      key: "attendance-trend",
      title: "Weekly attendance",
      description: "Submitted attendance only, across your assigned sections",
      href: "/attendance/analytics",
      width: "half",
      body: {
        kind: "trend",
        points: analytics.weekly.map((w) => ({ label: shortDate(w.period), value: w.percent })),
        unit: "%",
        threshold: analytics.threshold.value ?? undefined,
        empty: "No submitted attendance yet.",
      },
    });
    widgets.push({
      key: "section-attendance",
      title: "Section attendance",
      description: "Share of marked students present, by section",
      href: "/attendance/analytics",
      width: "half",
      body: {
        kind: "bars",
        rows: analytics.sections.map((s) => ({
          key: s.key,
          label: s.label,
          value: s.percent ?? 0,
          max: 100,
          display: s.percent === null ? "—" : `${s.percent.toFixed(0)}%${s.below ? ` · ${s.below} below` : ""}`,
          tone: analytics.threshold.value !== null && s.percent !== null && s.percent < analytics.threshold.value ? "warning" : "info",
        })),
        empty: "No submitted attendance for your sections yet.",
      },
    });
    widgets.push({
      key: "low-students",
      title: "Students below threshold",
      description: analytics.threshold.value !== null ? `Attendance under ${analytics.threshold.value}%` : undefined,
      href: "/attendance/analytics",
      width: "half",
      body: {
        kind: "table",
        filterable: true,
        columns: [
          { key: "student", label: "Student", sortable: true },
          { key: "section", label: "Section", sortable: true },
          { key: "percent", label: "Attendance", align: "right", sortable: true },
        ],
        rows: analytics.lowStudents.slice(0, 8).map((s) => ({
          id: s.studentId,
          href: `/attendance/students/${s.studentId}`,
          cells: {
            student: s.institutionalId ? `${s.name} (${s.institutionalId})` : s.name,
            section: s.section,
            percent: { text: pct(s.percent), tone: "warning", sort: s.percent ?? 0 },
          },
        })),
        empty: "No student in your sections is below the threshold.",
      },
    });
  }
  if (sections) {
    widgets.push({
      key: "my-sections",
      title: "Assigned sections and subjects",
      href: "/attendance/my-sections",
      width: "half",
      body: {
        kind: "table",
        filterable: true,
        columns: [
          { key: "subject", label: "Subject", sortable: true },
          { key: "section", label: "Section", sortable: true },
          { key: "submitted", label: "Submitted", align: "right", sortable: true },
        ],
        rows: sections.map((s) => ({
          id: `${s.subjectId}:${s.sectionId}`,
          cells: {
            subject: `${s.subjectCode} · ${s.subjectName}`,
            section: `${s.sectionName}${s.students !== null ? ` (${s.students})` : ""}`,
            submitted: { text: `${s.submitted}/${s.held}`, tone: s.submitted < s.held ? "warning" : "success", sort: s.held ? s.submitted / s.held : 1 },
          },
        })),
        empty: "No subjects are assigned to you.",
      },
    });
  }
  if (progress) {
    const items: ListItem[] = [
      ...progress.unrecorded.map((c) => ({
        id: `todo-${c.lectureId}`,
        title: `${c.subjectCode} · ${c.subjectName}`,
        subtitle: `${c.sectionName} · topics not recorded yet`,
        meta: shortDate(c.date),
        badge: { label: "Not recorded", tone: "warning" as const },
        href: takeHref(c.lectureId),
      })),
      ...progress.recent.map((r) => ({
        id: r.lectureId,
        title: `${r.subjectCode} · ${r.subjectName}`,
        subtitle: `${r.sectionName} · ${plural(r.subtopics, "syllabus subtopic")} covered${r.extras ? ` · ${plural(r.extras, "extra topic")} taught` : ""}`,
        meta: shortDate(r.date),
        badge: { label: "Recorded", tone: "success" as const },
        href: takeHref(r.lectureId),
      })),
    ];
    widgets.push({
      key: "class-progress",
      title: "Recent class progress",
      description: "Planned syllabus subtopics versus extra topics you actually taught",
      width: "half",
      body: { kind: "list", items, empty: "No class progress recorded yet." },
    });
  }
  if (classes) {
    widgets.push({
      key: "upcoming",
      title: "Upcoming teaching sessions",
      description: "Next 7 days",
      width: "half",
      body: {
        kind: "list",
        items: upcoming.slice(0, 8).map((c) => ({ ...classItem(c), meta: `${shortDate(c.date)} ${clock(c.startMinutes)}`, badge: undefined })),
        empty: "No classes in the next 7 days.",
      },
    });
  }

  const quickActions: QuickAction[] = [
    { key: "mark-attendance", label: "Mark attendance", href: pendingToday[0] ? takeHref(pendingToday[0].lectureId) : "/attendance", icon: "clipboard-check" },
    { key: "class-progress", label: "Record class progress", href: progress?.unrecorded[0] ? takeHref(progress.unrecorded[0].lectureId) : "/attendance", icon: "book-open" },
    { key: "analytics", label: "Attendance analytics", href: "/attendance/analytics", icon: "bar-chart" },
    { key: "sections", label: "Assigned sections", href: "/attendance/my-sections", icon: "layers" },
    { key: "students", label: "Student profiles", href: "/students", icon: "users" },
  ];

  return {
    context: [
      sections ? `${plural(new Set(sections.map((s) => s.sectionId)).size, "section")} · ${plural(new Set(sections.map((s) => s.subjectId)).size, "subject")}` : "Faculty",
    ],
    metrics,
    actions,
    quickActions,
    widgets,
  };
}
