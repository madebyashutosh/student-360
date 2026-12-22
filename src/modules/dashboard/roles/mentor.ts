import type { Actor } from "@/lib/permissions/types";
import { getAcademicConcerns, CONCERN_SGPA } from "@/modules/academics";
import { getAttendanceAnalytics } from "@/modules/attendance";
import {
  FOLLOW_UP_STATE_BADGE,
  FOLLOW_UP_STATE_LABELS,
  PRIORITY_LABELS,
  STATUS_LABELS,
  followUpListSchema,
  getMentoringDashboard,
  interventionListSchema,
  listFollowUps,
  listInterventions,
  listMentoringStudents,
  listSessions,
  myStudentsSchema,
  sessionListSchema,
  withMentoringScope,
  MEETING_TYPE_LABELS,
} from "@/modules/mentoring";
import type { ActionItem, Metric, QuickAction, RoleBuild, Tone, Widget } from "../shared";
import { guard, pct, plural, shortDate } from "../util";

const isoOf = (d: Date) => d.toISOString().slice(0, 10);
const PRIORITY_TONE: Record<"LOW" | "MEDIUM" | "HIGH", Tone> = { LOW: "neutral", MEDIUM: "info", HIGH: "error" };

/**
 * Mentor dashboard. The actor is first given their active mentee assignments (read fresh), and every service below
 * restricts itself to those students: mentoring records, attendance analytics (MENTOR scope) and academic results.
 */
export async function buildMentor(actor: Actor): Promise<RoleBuild> {
  const scoped = await withMentoringScope(actor);
  const [summary, attention, overdue, open, interventions, highPriority, sessions, analytics, concerns] = await Promise.all([
    guard(() => getMentoringDashboard(scoped, {})),
    guard(() => listMentoringStudents(scoped, myStudentsSchema.parse({ attention: "needs", sort: "followUps", order: "desc", pageSize: 6 }))),
    guard(() => listFollowUps(scoped, followUpListSchema.parse({ view: "overdue", pageSize: 5 }))),
    guard(() => listFollowUps(scoped, followUpListSchema.parse({ view: "open", pageSize: 8 }))),
    guard(() => listInterventions(scoped, interventionListSchema.parse({ scope: "active", pageSize: 6 }))),
    guard(() => listInterventions(scoped, interventionListSchema.parse({ scope: "active", priority: "HIGH", pageSize: 1 }))),
    guard(() => listSessions(scoped, sessionListSchema.parse({ pageSize: 5 }))),
    guard(() => getAttendanceAnalytics(scoped, {})),
    guard(() => getAcademicConcerns(scoped, 6)),
  ]);

  const mentees = summary?.studentsInScope ?? 0;
  const metrics: Metric[] = [];
  if (summary) {
    metrics.push({ key: "mentees", label: "Assigned mentees", value: String(mentees), context: `${plural(summary.totalSessions, "session")} recorded`, href: "/mentoring/my-students" });
    metrics.push({
      key: "follow-ups",
      label: "Pending follow-ups",
      value: String(summary.pendingFollowUps),
      context: overdue?.total ? `${overdue.total} overdue` : "None overdue",
      href: "/mentoring/follow-ups",
      tone: overdue?.total ? "error" : "success",
    });
    metrics.push({
      key: "interventions",
      label: "Mentees with open interventions",
      value: String(summary.studentsWithOpenInterventions),
      context: highPriority?.total ? `${highPriority.total} high priority` : "No high priority",
      href: "/mentoring/interventions",
      tone: highPriority?.total ? "warning" : undefined,
    });
  }
  if (analytics) {
    metrics.push({
      key: "low-attendance",
      label: "Low attendance",
      value: String(analytics.lowTotal),
      context: analytics.threshold.value !== null ? `Mentees under ${analytics.threshold.value}% · last 90 days` : "No threshold configured",
      href: "/attendance/analytics",
      tone: analytics.lowTotal ? "warning" : "success",
    });
  }
  if (concerns) {
    metrics.push({
      key: "academic",
      label: "Academic concerns",
      value: String(concerns.total),
      context: `Backlog or SGPA below ${CONCERN_SGPA}`,
      href: "/mentoring/my-students",
      tone: concerns.total ? "warning" : "success",
    });
  }

  const actions: ActionItem[] = [];
  if (overdue && overdue.total > 0) {
    actions.push({
      key: "follow-ups-overdue",
      title: "Overdue follow-ups",
      detail: overdue.items.slice(0, 2).map((f) => f.student.name).join(", "),
      count: overdue.total,
      due: isoOf(overdue.items[0].dueDate),
      overdue: true,
      priority: 1,
      href: "/mentoring/follow-ups",
      cta: "Update follow-ups",
    });
  }
  if (highPriority && highPriority.total > 0) {
    actions.push({
      key: "interventions-high",
      title: "High-priority interventions open",
      detail: highPriority.items[0]?.student.name,
      count: highPriority.total,
      priority: 1,
      href: "/mentoring/interventions",
      cta: "Review",
    });
  }
  const dueSoon = open?.items.filter((f) => f.state === "DUE_SOON") ?? [];
  if (dueSoon.length) {
    actions.push({
      key: "follow-ups-soon",
      title: "Follow-ups due soon",
      count: dueSoon.length,
      due: isoOf(dueSoon[0].dueDate),
      priority: 2,
      href: "/mentoring/follow-ups",
      cta: "Open follow-ups",
    });
  }
  if (analytics && analytics.lowTotal > 0) {
    actions.push({ key: "low-attendance", title: "Mentees below attendance threshold", detail: "Consider a mentoring session", count: analytics.lowTotal, priority: 2, href: "/attendance/analytics", cta: "View mentees" });
  }
  if (concerns && concerns.total > 0) {
    actions.push({ key: "academic-concerns", title: "Mentees with academic concerns", detail: concerns.students.slice(0, 2).map((s) => s.name).join(", "), count: concerns.total, priority: 2, href: `/students/${concerns.students[0].studentId}`, cta: "Open mentee" });
  }

  const widgets: Widget[] = [];
  if (attention) {
    widgets.push({
      key: "attention",
      title: "Mentees needing attention",
      description: "Overdue follow-up or high-priority intervention",
      href: "/mentoring/my-students",
      width: "half",
      body: {
        kind: "table",
        filterable: true,
        columns: [
          { key: "student", label: "Mentee", sortable: true },
          { key: "overdue", label: "Overdue", align: "right", sortable: true },
          { key: "open", label: "Open interventions", align: "right", sortable: true },
        ],
        rows: attention.items.map((r) => ({
          id: r.student.id,
          href: `/students/${r.student.id}`,
          cells: {
            student: r.student.institutionalId ? `${r.student.name} (${r.student.institutionalId})` : r.student.name,
            overdue: { text: String(r.overdueFollowUps), tone: r.overdueFollowUps ? "error" : "neutral", sort: r.overdueFollowUps },
            open: { text: String(r.openInterventions), tone: r.highPriorityInterventions ? "warning" : "neutral", sort: r.openInterventions },
          },
        })),
        empty: "No mentee needs attention right now.",
      },
    });
  }
  if (open) {
    widgets.push({
      key: "follow-ups",
      title: "Pending follow-ups",
      description: open.total > open.items.length ? `${open.items.length} of ${open.total}` : undefined,
      href: "/mentoring/follow-ups",
      width: "half",
      body: {
        kind: "list",
        items: open.items.map((f) => ({ id: f.id, title: f.student.name, subtitle: f.note, meta: shortDate(isoOf(f.dueDate)), badge: { label: FOLLOW_UP_STATE_LABELS[f.state], tone: FOLLOW_UP_STATE_BADGE[f.state] }, href: "/mentoring/follow-ups" })),
        empty: "No pending follow-ups.",
      },
    });
  }
  if (analytics) {
    widgets.push({
      key: "low-attendance",
      title: "Mentees with low attendance",
      description: analytics.threshold.value !== null ? `Under ${analytics.threshold.value}% of submitted classes` : undefined,
      href: "/attendance/analytics",
      width: "half",
      body: {
        kind: "table",
        filterable: true,
        columns: [
          { key: "student", label: "Mentee", sortable: true },
          { key: "section", label: "Section", sortable: true },
          { key: "percent", label: "Attendance", align: "right", sortable: true },
        ],
        rows: analytics.lowStudents.slice(0, 8).map((s) => ({
          id: s.studentId,
          href: `/attendance/students/${s.studentId}`,
          cells: { student: s.institutionalId ? `${s.name} (${s.institutionalId})` : s.name, section: s.section, percent: { text: pct(s.percent), tone: "warning", sort: s.percent ?? 0 } },
        })),
        empty: "No mentee is below the attendance threshold.",
      },
    });
  }
  if (concerns) {
    widgets.push({
      key: "academic-concerns",
      title: "Academic performance concerns",
      description: "Published results only",
      width: "half",
      body: {
        kind: "table",
        columns: [
          { key: "student", label: "Mentee", sortable: true },
          { key: "sgpa", label: "Latest SGPA", align: "right", sortable: true },
          { key: "backlogs", label: "Backlogs", align: "right", sortable: true },
        ],
        rows: concerns.students.map((s) => ({
          id: s.studentId,
          href: `/academics/students/${s.studentId}`,
          cells: {
            student: s.institutionalId ? `${s.name} (${s.institutionalId})` : s.name,
            sgpa: s.latestSgpa === null ? "—" : { text: s.latestSgpa.toFixed(2), tone: s.latestSgpa < CONCERN_SGPA ? "warning" : "neutral", sort: s.latestSgpa },
            backlogs: { text: String(s.activeBacklogs), tone: s.activeBacklogs ? "error" : "neutral", sort: s.activeBacklogs },
          },
        })),
        empty: "No academic concerns among your mentees.",
      },
    });
  }
  if (interventions) {
    widgets.push({
      key: "interventions",
      title: "Intervention status",
      href: "/mentoring/interventions",
      width: "half",
      body: {
        kind: "list",
        items: interventions.items.map((i) => ({
          id: i.id,
          title: i.student.name,
          subtitle: `${i.reason} · ${PRIORITY_LABELS[i.priority]} priority`,
          badge: { label: STATUS_LABELS[i.status], tone: i.priority === "HIGH" ? "error" : PRIORITY_TONE[i.priority] },
          href: `/mentoring/interventions/${i.id}`,
        })),
        empty: "No active interventions.",
      },
    });
  }
  if (sessions) {
    widgets.push({
      key: "sessions",
      title: "Recent mentoring interactions",
      href: "/mentoring/records",
      width: "half",
      body: {
        kind: "timeline",
        items: sessions.items.map((s) => ({ id: s.id, title: `${MEETING_TYPE_LABELS[s.meetingType]} with ${s.student.name}`, detail: s.summary, at: s.meetingDate.toISOString(), href: `/mentoring/records/${s.id}` })),
        empty: "No mentoring sessions recorded yet.",
      },
    });
  }

  const quickActions: QuickAction[] = [
    { key: "mentees", label: "Open mentee profile", href: "/mentoring/my-students", icon: "users" },
    { key: "observations", label: "Add mentoring observations", href: "/mentoring/records", icon: "message" },
    { key: "interventions", label: "Record interventions", href: "/mentoring/interventions", icon: "target" },
    { key: "follow-ups", label: "Update follow-up status", href: "/mentoring/follow-ups", icon: "list-checks" },
  ];

  return { context: [summary ? `Mentor for ${plural(mentees, "student")}` : "Mentor"], metrics, actions, quickActions, widgets };
}
