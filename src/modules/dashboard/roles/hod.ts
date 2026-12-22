import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { getAcademicDashboard } from "@/modules/academics";
import { analyticsQuerySchema, getAttendanceAnalytics, getTeacherSubmissionStatus } from "@/modules/attendance";
import { getMentoringDashboard } from "@/modules/mentoring";
import { getPlacementOverview } from "@/modules/placements";
import { getStudentSummary } from "@/modules/students";
import { getVerificationOverview, verificationFilterSchema } from "@/modules/verification";
import type { ActionItem, Metric, RoleBuild, Widget } from "../shared";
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

/** HoD / Dean: the same views as the administrator, narrowed by each source to the actor's own department(s). */
export async function buildHod(actor: Actor): Promise<RoleBuild> {
  const [departments, students, mentoring, attendance, academics, verification, placements, submissions] = await Promise.all([
    actor.departmentIds?.length ? prisma.department.findMany({ where: { id: { in: actor.departmentIds } }, select: { name: true }, orderBy: { name: "asc" } }) : Promise.resolve([]),
    guard(() => getStudentSummary(actor)),
    guard(() => getMentoringDashboard(actor, {})),
    guard(() => getAttendanceAnalytics(actor, analyticsQuerySchema.parse({}))),
    guard(() => getAcademicDashboard(actor)),
    guard(() => getVerificationOverview(actor, verificationFilterSchema.parse({ pageSize: 1 }))),
    guard(() => getPlacementOverview(actor, {})),
    guard(() => getTeacherSubmissionStatus(actor)),
  ]);
  const departmentLabel = departments.map((d) => d.name).join(", ");

  const metrics: Metric[] = [];
  const actions: ActionItem[] = [];
  const widgets: Widget[] = [];
  const notices: NonNullable<RoleBuild["notices"]> = [];

  if (students) {
    metrics.push({ key: "students", label: "Department students", value: String(students.active), context: `Active of ${students.total} records · ${students.graduated} graduated`, href: "/students" });
    if (students.incomplete > 0) {
      actions.push({ key: "incomplete-profiles", title: "Incomplete student profiles", detail: "Missing contact, guardian, section or semester details", count: students.incomplete, priority: 3, href: "/students?incomplete=1", cta: "Review students" });
      notices.push({ tone: "warning", text: `${plural(students.incomplete, "student record")} in your department have incomplete profile details.`, href: "/students?incomplete=1" });
    }
  }

  if (attendance) {
    metrics.push({
      key: "attendance",
      label: "Department attendance",
      value: pct(attendance.overall.percent, 1),
      context: `${shortDate(attendance.range.from)} – ${shortDate(attendance.range.to)} · ${plural(attendance.lowTotal, "student")} below minimum`,
      href: "/attendance/analytics",
      tone: toneForPercent(attendance.overall.percent, attendance.threshold.value),
      spark: attendanceSpark(attendance),
    });
    if (attendance.lowTotal > 0)
      actions.push({ key: "low-attendance", title: "Students below attendance minimum", detail: "Eligibility at risk; consider mentoring intervention", count: attendance.lowTotal, priority: 2, href: "/attendance/eligibility", cta: "Open eligibility" });
  }

  if (academics) {
    metrics.push({
      key: "academics",
      label: "Average CGPA",
      value: academics.averageCgpa === null ? "—" : academics.averageCgpa.toFixed(2),
      context: `${academics.withPublishedResults} students with results · ${academics.withActiveBacklogs} with active backlogs`,
      href: "/academics",
    });
  }

  if (verification) {
    const pending = verification.totals.PENDING;
    metrics.push({ key: "verification", label: "Pending verifications", value: String(pending), context: `${verification.totals.CORRECTION_REQUESTED} awaiting correction`, href: "/verification?status=PENDING", tone: pending > 0 ? "warning" : "success" });
    if (pending > 0)
      actions.push({ key: "verification-pending", title: "Verify department records", detail: "Achievements and placement records awaiting a decision", count: pending, priority: 1, href: "/verification?status=PENDING", cta: "Open queue" });
  }

  if (placements) metrics.push({ key: "placements", label: "Placed students", value: String(placements.placedStudents), context: `${placements.totalRecords} offer records`, href: "/placements" });

  const outstanding = submissions?.filter((s) => s.missed + s.drafts > 0) ?? [];
  if (outstanding.length > 0) {
    const count = outstanding.reduce((n, s) => n + s.missed + s.drafts, 0);
    const oldest = outstanding.flatMap((s) => (s.oldestOutstanding ? [s.oldestOutstanding] : [])).sort()[0];
    actions.push({ key: "attendance-submissions", title: "Attendance not submitted by teachers", detail: `${plural(outstanding.length, "teacher")} with classes outstanding in the last 14 days`, count, due: oldest, overdue: true, priority: 1, href: "/attendance/analytics", cta: "Monitor attendance" });
  }

  if (mentoring) {
    if (mentoring.overdueFollowUps > 0)
      actions.push({ key: "overdue-followups", title: "Overdue mentoring follow-ups", detail: `${plural(mentoring.studentsWithOpenInterventions, "student")} with open interventions`, count: mentoring.overdueFollowUps, overdue: true, priority: 2, href: "/mentoring/follow-ups", cta: "Review follow-ups" });
    if (mentoring.studentsWithoutMentor > 0)
      actions.push({ key: "no-mentor", title: "Students without a mentor", count: mentoring.studentsWithoutMentor, priority: 3, href: "/mentoring/assignments", cta: "Assign mentors" });
    widgets.push(...distributionWidgets(mentoring, false));
  }

  if (attendance) {
    widgets.push(attendanceTrendWidget(attendance, "Department attendance trend"));
    widgets.push(attendanceGroupWidget(attendance, "sections", "Attendance by section"));
  }
  if (academics) widgets.push(academicWidget(academics));

  if (mentoring)
    widgets.push({
      key: "intervention",
      title: "Students requiring intervention",
      description: "Mentoring signals within your department",
      href: "/mentoring",
      body: {
        kind: "list",
        empty: "No students need intervention.",
        items: [
          { id: "interventions", title: "Open interventions", meta: String(mentoring.studentsWithOpenInterventions), subtitle: "Students", href: "/mentoring/interventions", badge: mentoring.studentsWithOpenInterventions ? { label: "Open", tone: "warning" } : undefined },
          { id: "overdue", title: "Overdue follow-ups", meta: String(mentoring.overdueFollowUps), subtitle: `${mentoring.pendingFollowUps} pending in total`, href: "/mentoring/follow-ups", badge: mentoring.overdueFollowUps ? { label: "Overdue", tone: "error" } : undefined },
          ...(academics ? [{ id: "backlogs", title: "Students with active backlogs", meta: String(academics.withActiveBacklogs), href: "/academics" }] : []),
        ],
      },
    });

  if (submissions)
    widgets.push({
      key: "teacher-submissions",
      title: "Teacher-wise attendance submission",
      description: "Last 14 days. Drafts and missing submissions are shown separately and never counted as absences.",
      href: "/attendance/analytics",
      width: "full",
      body: {
        kind: "table",
        filterable: true,
        empty: "No classes were held in this period.",
        columns: [
          { key: "teacher", label: "Teacher", sortable: true },
          { key: "held", label: "Held", align: "right", sortable: true },
          { key: "submitted", label: "Submitted", align: "right", sortable: true },
          { key: "drafts", label: "Draft only", align: "right", sortable: true },
          { key: "missed", label: "Not submitted", align: "right", sortable: true },
          { key: "today", label: "Due today", align: "right", sortable: true },
          { key: "oldest", label: "Oldest outstanding", sortable: true },
        ],
        rows: submissions.map((s) => ({
          id: s.facultyId,
          cells: {
            teacher: s.name,
            held: s.held,
            submitted: s.submitted,
            drafts: { text: String(s.drafts), tone: s.drafts ? ("warning" as const) : undefined, sort: s.drafts },
            missed: { text: String(s.missed), tone: s.missed ? ("error" as const) : undefined, sort: s.missed },
            today: s.pendingToday,
            oldest: { text: s.oldestOutstanding ? shortDate(s.oldestOutstanding) : "—", sort: s.oldestOutstanding ?? "" },
          },
        })),
      },
    });

  if (attendance) widgets.push(lowAttendanceWidget(attendance, "Students below attendance minimum"));
  if (verification) widgets.push(verificationWidget(verification));
  if (placements) widgets.push(placementWidget(placements));
  if (verification) widgets.push(verificationActivityWidget(verification, "Recent departmental activity"));

  return {
    context: [departmentLabel || "Department scope", ...(mentoring ? [`${mentoring.studentsInScope} students`] : [])],
    metrics,
    actions,
    quickActions: [
      { key: "analytics", label: "Department analytics", href: "/attendance/analytics", icon: "bar-chart" },
      { key: "students", label: "Review student records", href: "/students", icon: "users" },
      { key: "attendance", label: "Monitor attendance", href: "/attendance/eligibility", icon: "clipboard-check" },
      { key: "verification", label: "Review verifications", href: "/verification", icon: "shield-check" },
      { key: "reports", label: "Authorised reports", href: "/attendance/reports", icon: "file-text" },
    ],
    widgets,
    notices,
  };
}
