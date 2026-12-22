import type { Actor } from "@/lib/permissions/types";
import { getAcademicDashboard } from "@/modules/academics";
import { getAdminOverview } from "@/modules/admin";
import { analyticsQuerySchema, getAttendanceAnalytics, getTeacherSubmissionStatus } from "@/modules/attendance";
import { getMentoringDashboard } from "@/modules/mentoring";
import { getPlacementOverview } from "@/modules/placements";
import { getStudentSummary } from "@/modules/students";
import { getVerificationOverview, verificationFilterSchema } from "@/modules/verification";
import type { ActionItem, ListItem, Metric, RoleBuild, TableRow, TimelineEntry, Widget } from "../shared";
import { guard, pct, plural, shortDate } from "../util";
import {
  academicWidget,
  attendanceGroupWidget,
  attendanceSpark,
  attendanceTrendWidget,
  distributionWidgets,
  lowAttendanceWidget,
  placementWidget,
  toneForPercent,
  verificationActivityWidget,
  verificationWidget,
} from "./shared-widgets";

/** Administrator: institution-wide figures. Every source applies the actor's own scope, which for an administrator is everything. */
export async function buildAdmin(actor: Actor): Promise<RoleBuild> {
  const [students, mentoring, attendance, academics, verification, placements, admin, submissions] = await Promise.all([
    guard(() => getStudentSummary(actor)),
    guard(() => getMentoringDashboard(actor, {})),
    guard(() => getAttendanceAnalytics(actor, analyticsQuerySchema.parse({}))),
    guard(() => getAcademicDashboard(actor)),
    guard(() => getVerificationOverview(actor, verificationFilterSchema.parse({ pageSize: 1 }))),
    guard(() => getPlacementOverview(actor, {})),
    guard(() => getAdminOverview(actor)),
    guard(() => getTeacherSubmissionStatus(actor)),
  ]);

  const metrics: Metric[] = [];
  const actions: ActionItem[] = [];
  const widgets: Widget[] = [];
  const notices: NonNullable<RoleBuild["notices"]> = [];

  if (students) {
    metrics.push({
      key: "students",
      label: "Student strength",
      value: String(students.active),
      context: `Active of ${students.total} records · ${students.graduated} graduated`,
      href: "/students",
    });
    if (students.incomplete > 0) {
      actions.push({ key: "incomplete-profiles", title: "Complete student profiles", detail: "Missing contact, guardian, section or semester details", count: students.incomplete, priority: 3, href: "/students?incomplete=1", cta: "Review students" });
      notices.push({ tone: "warning", text: `${plural(students.incomplete, "student record")} have incomplete profile details.`, href: "/students?incomplete=1" });
    }
  }

  if (attendance) {
    metrics.push({
      key: "attendance",
      label: "Institutional attendance",
      value: pct(attendance.overall.percent, 1),
      context: `${shortDate(attendance.range.from)} – ${shortDate(attendance.range.to)} · ${plural(attendance.lowTotal, "student")} below minimum`,
      href: "/attendance/analytics",
      tone: toneForPercent(attendance.overall.percent, attendance.threshold.value),
      spark: attendanceSpark(attendance),
    });
  }

  if (academics) {
    metrics.push({
      key: "academics",
      label: "Average CGPA",
      value: academics.averageCgpa === null ? "—" : academics.averageCgpa.toFixed(2),
      context: `${academics.withPublishedResults} students with published results · ${academics.withActiveBacklogs} with active backlogs`,
      href: "/academics",
    });
    if (academics.pendingDrafts > 0)
      actions.push({ key: "marks-drafts", title: "Publish draft results", detail: "Imported marks waiting for review and publication", count: academics.pendingDrafts, priority: 3, href: "/academics/examinations", cta: "Review results" });
  }

  if (verification) {
    const pending = verification.totals.PENDING;
    metrics.push({
      key: "verification",
      label: "Pending verifications",
      value: String(pending),
      context: `${verification.totals.CORRECTION_REQUESTED} awaiting correction · achievements and placements`,
      href: "/verification?status=PENDING",
      tone: pending > 0 ? "warning" : "success",
    });
    if (pending > 0)
      actions.push({ key: "verification-pending", title: "Verify submitted records", detail: "Achievements and placement records awaiting a decision", count: pending, priority: 1, href: "/verification?status=PENDING", cta: "Open queue" });
  }

  if (placements)
    metrics.push({
      key: "placements",
      label: "Placed students",
      value: String(placements.placedStudents),
      context: `${placements.totalRecords} offer records · ${placements.pendingRecords} pending verification`,
      href: "/placements",
    });

  if (mentoring) {
    if (mentoring.overdueFollowUps > 0)
      actions.push({ key: "overdue-followups", title: "Overdue mentoring follow-ups", detail: `${plural(mentoring.studentsWithOpenInterventions, "student")} with open interventions`, count: mentoring.overdueFollowUps, overdue: true, priority: 2, href: "/mentoring/follow-ups", cta: "Review follow-ups" });
    if (mentoring.studentsWithoutMentor > 0)
      actions.push({ key: "no-mentor", title: "Assign mentors", detail: "Active students without a mentor", count: mentoring.studentsWithoutMentor, priority: 3, href: "/mentoring/assignments", cta: "Assign mentors" });
    widgets.push(...distributionWidgets(mentoring, true));
  }

  if (admin?.users) {
    if (admin.users.pending > 0) {
      actions.push({ key: "pending-users", title: "Accounts awaiting activation", detail: "Invited users who have not set a password", count: admin.users.pending, priority: 3, href: "/admin/users", cta: "Manage users" });
      notices.push({ tone: "info", text: `${plural(admin.users.pending, "account")} still waiting to be activated.`, href: "/admin/users" });
    }
    if (admin.users.disabled > 0) notices.push({ tone: "neutral", text: `${plural(admin.users.disabled, "account")} suspended or deactivated.`, href: "/admin/users" });
  }

  const outstanding = submissions?.filter((t) => t.missed + t.drafts > 0) ?? [];
  if (outstanding.length > 0) {
    const oldest = outstanding.flatMap((t) => (t.oldestOutstanding ? [t.oldestOutstanding] : [])).sort()[0];
    actions.push({
      key: "attendance-submissions",
      title: "Attendance not submitted",
      detail: `${plural(outstanding.length, "teacher")} with classes outstanding in the last 14 days`,
      count: outstanding.reduce((n, t) => n + t.missed + t.drafts, 0),
      due: oldest,
      overdue: true,
      priority: 2,
      href: "/attendance/analytics",
      cta: "See teachers",
    });
  }

  if (attendance) {
    widgets.push(attendanceTrendWidget(attendance, "Institutional attendance trend"));
    widgets.push(attendanceGroupWidget(attendance, "batches", "Attendance by batch"));
  }
  if (academics) widgets.push(academicWidget(academics));
  if (placements) widgets.push(placementWidget(placements));
  if (verification) widgets.push(verificationWidget(verification));
  if (attendance) widgets.push(lowAttendanceWidget(attendance, "Students requiring attention: low attendance"));

  if (submissions && submissions.some((s) => s.missed + s.drafts > 0)) {
    const rows: TableRow[] = submissions
      .filter((s) => s.missed + s.drafts > 0)
      .slice(0, 8)
      .map((s) => ({
        id: s.facultyId,
        cells: {
          teacher: s.name,
          held: s.held,
          submitted: s.submitted,
          outstanding: { text: String(s.missed + s.drafts), tone: s.missed > 0 ? ("error" as const) : ("warning" as const), sort: s.missed + s.drafts },
        },
      }));
    widgets.push({
      key: "submission-status",
      title: "Attendance submission, last 14 days",
      description: "Teachers with classes still outstanding. Drafts and missing submissions are not absences.",
      href: "/attendance/analytics",
      body: {
        kind: "table",
        filterable: true,
        empty: "Every class has submitted attendance.",
        columns: [
          { key: "teacher", label: "Teacher", sortable: true },
          { key: "held", label: "Held", align: "right", sortable: true },
          { key: "submitted", label: "Submitted", align: "right", sortable: true },
          { key: "outstanding", label: "Outstanding", align: "right", sortable: true },
        ],
        rows,
      },
    });
  }

  if (mentoring)
    widgets.push({
      key: "attention-summary",
      title: "Students requiring attention",
      description: "Mentoring signals across the institution",
      href: "/mentoring",
      body: {
        kind: "list",
        empty: "No students need attention.",
        items: ([
          { id: "interventions", title: "Open interventions", meta: String(mentoring.studentsWithOpenInterventions), subtitle: "Students", href: "/mentoring/interventions", badge: mentoring.studentsWithOpenInterventions ? { label: "Open", tone: "warning" } : undefined },
          { id: "overdue", title: "Overdue follow-ups", meta: String(mentoring.overdueFollowUps), subtitle: `${mentoring.pendingFollowUps} pending in total`, href: "/mentoring/follow-ups", badge: mentoring.overdueFollowUps ? { label: "Overdue", tone: "error" } : undefined },
          ...(academics ? [{ id: "backlogs", title: "Students with active backlogs", meta: String(academics.withActiveBacklogs), href: "/academics" }] : []),
          ...(attendance ? [{ id: "attendance", title: "Students below attendance minimum", meta: String(attendance.lowTotal), href: "/attendance/eligibility" }] : []),
        ] satisfies ListItem[]).filter((i) => i.meta !== "0" || i.id === "interventions"),
      },
    });

  if (verification) widgets.push(verificationActivityWidget(verification, "Recent institutional activity"));

  if (admin?.changes) {
    const items: TimelineEntry[] = admin.changes.slice(0, 8).map((e) => ({ id: e.id, title: e.summary, actor: e.actorLabel ?? undefined, at: e.createdAt.toISOString() }));
    widgets.push({ key: "audit-activity", title: "Audit activity", description: "Recent administrative changes", href: "/admin/audit-logs", body: { kind: "timeline", items, empty: "No administrative changes yet." } });
  }

  return {
    context: ["Institution-wide access", ...(admin?.users ? [`${admin.users.active} active users`] : [])],
    metrics,
    actions,
    quickActions: [
      { key: "add-student", label: "Add student", href: "/students", icon: "user-plus" },
      { key: "users", label: "Manage users", href: "/admin/users", icon: "users" },
      { key: "structure", label: "Institutional structure", href: "/admin/structure", icon: "building" },
      { key: "marks", label: "Upload academic records", href: "/academics/marks", icon: "upload" },
      { key: "verification", label: "Review verifications", href: "/verification", icon: "shield-check" },
      { key: "reports", label: "Attendance reports", href: "/attendance/reports", icon: "bar-chart" },
    ],
    widgets,
    notices,
  };
}
