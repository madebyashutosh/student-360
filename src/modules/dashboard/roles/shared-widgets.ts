import type { AttendanceAnalytics } from "@/modules/attendance";
import type { AcademicDashboard } from "@/modules/academics";
import type { MentoringDashboard } from "@/modules/mentoring";
import { PLACEMENT_STATUS_LABELS, type PlacementOverview } from "@/modules/placements";
import { VERIFICATION_STATE_LABELS, type VerificationOverview } from "@/modules/verification";
import type { BarRow, TimelineEntry, Tone, Widget } from "../shared";
import { pct, shortDate } from "../util";

/** Widgets shared by the institution-wide (Administrator) and department (HoD / Dean) dashboards. */

export const toneForPercent = (value: number | null, threshold: number | null): Tone =>
  value === null || threshold === null ? "neutral" : value < threshold ? "error" : value < threshold + 5 ? "warning" : "success";

/** Weekly attendance percentages, oldest first, for a sparkline. */
export const attendanceSpark = (a: AttendanceAnalytics): number[] => a.weekly.flatMap((w) => (w.percent === null ? [] : [Math.round(w.percent * 10) / 10]));

export function distributionWidgets(m: MentoringDashboard, withDepartments: boolean): Widget[] {
  const widgets: Widget[] = [];
  if (withDepartments)
    widgets.push({
      key: "students-by-department",
      title: "Students by department",
      description: "Active students",
      href: "/students",
      body: { kind: "bars", empty: "No students yet.", rows: m.byDepartment.map((r): BarRow => ({ key: r.key, label: r.label, value: r.students, href: r.key === "none" ? undefined : `/students?dept=${r.key}` })) },
    });
  widgets.push({
    key: "students-by-batch",
    title: "Students by batch",
    description: "Active students by admission year",
    href: "/students",
    body: { kind: "bars", empty: "No students yet.", rows: m.byBatch.map((r): BarRow => ({ key: r.key, label: r.label, value: r.students })) },
  });
  return widgets;
}

export function attendanceTrendWidget(a: AttendanceAnalytics, title: string): Widget {
  return {
    key: "attendance-trend",
    title,
    description: `Weekly, ${shortDate(a.range.from)} – ${shortDate(a.range.to)}. Submitted sessions only; drafts and missing submissions are not absences.`,
    href: "/attendance/analytics",
    body: {
      kind: "trend",
      unit: "%",
      threshold: a.threshold.value ?? undefined,
      empty: "No submitted attendance in this period.",
      points: a.weekly.map((w) => ({ label: shortDate(w.period), value: w.percent === null ? null : Math.round(w.percent * 10) / 10 })),
    },
  };
}

export function attendanceGroupWidget(a: AttendanceAnalytics, by: "batches" | "sections", title: string): Widget {
  return {
    key: `attendance-${by}`,
    title,
    description: a.threshold.value === null ? "Share of marked student-records attended" : `Minimum ${a.threshold.value}%`,
    href: "/attendance/analytics",
    body: {
      kind: "bars",
      empty: "No attendance recorded yet.",
      rows: a[by].map((g): BarRow => ({
        key: g.key,
        label: g.label,
        value: g.percent ?? 0,
        max: 100,
        display: g.percent === null ? "—" : pct(g.percent, 1),
        hint: g.below ? `${g.below} of ${g.students} below minimum` : `${g.students} students`,
        tone: toneForPercent(g.percent, a.threshold.value),
      })),
    },
  };
}

export function lowAttendanceWidget(a: AttendanceAnalytics, title: string): Widget {
  return {
    key: "low-attendance",
    title,
    description: a.lowTotal > a.lowStudents.length ? `Showing ${a.lowStudents.length} of ${a.lowTotal}` : `${a.lowTotal} students`,
    href: "/attendance/eligibility",
    width: "full",
    body: {
      kind: "table",
      filterable: true,
      empty: "No student is below the attendance minimum.",
      columns: [
        { key: "student", label: "Student", sortable: true },
        { key: "section", label: "Section", sortable: true },
        { key: "attended", label: "Attended / marked", align: "right" },
        { key: "percent", label: "Attendance", align: "right", sortable: true },
      ],
      rows: a.lowStudents.slice(0, 10).map((s) => ({
        id: s.studentId,
        href: `/attendance/students/${s.studentId}`,
        cells: {
          student: s.institutionalId ? `${s.name} · ${s.institutionalId}` : s.name,
          section: s.section,
          attended: `${s.attended} / ${s.marked}`,
          percent: { text: pct(s.percent, 1), tone: s.percent !== null && s.percent < 60 ? ("error" as const) : ("warning" as const), sort: s.percent ?? 0 },
        },
      })),
    },
  };
}

export function academicWidget(ac: AcademicDashboard): Widget {
  return {
    key: "academic-performance",
    title: "Academic performance by semester",
    description: "Published results only. Pass rate counts first attempts.",
    href: "/academics",
    body: {
      kind: "table",
      empty: "No published results yet.",
      columns: [
        { key: "semester", label: "Semester", sortable: true },
        { key: "students", label: "Students", align: "right", sortable: true },
        { key: "sgpa", label: "Average SGPA", align: "right", sortable: true },
        { key: "pass", label: "Pass rate", align: "right", sortable: true },
      ],
      rows: ac.semesters.map((s) => ({
        id: String(s.semester),
        cells: {
          semester: { text: `Semester ${s.semester}`, sort: s.semester },
          students: s.students,
          sgpa: { text: s.averageSgpa === null ? "—" : s.averageSgpa.toFixed(2), sort: s.averageSgpa ?? 0 },
          pass: { text: pct(s.passRate, 1), sort: s.passRate ?? 0, tone: s.passRate !== null && s.passRate < 70 ? "warning" : undefined },
        },
      })),
    },
  };
}

export function verificationWidget(v: VerificationOverview): Widget {
  return {
    key: "verification-queue",
    title: "Verification queue",
    description: `${v.totals.PENDING} pending · ${v.totals.CORRECTION_REQUESTED} awaiting correction`,
    href: "/verification",
    body: {
      kind: "bars",
      empty: "No records to verify.",
      rows: v.byModule.map((m): BarRow => ({
        key: m.key,
        label: m.label,
        value: m.counts.PENDING,
        max: Math.max(m.total, 1),
        display: `${m.counts.PENDING} pending of ${m.total}`,
        hint: `${m.counts.VERIFIED} ${VERIFICATION_STATE_LABELS.VERIFIED.toLowerCase()}, ${m.counts.REJECTED} ${VERIFICATION_STATE_LABELS.REJECTED.toLowerCase()}`,
        tone: m.counts.PENDING ? "warning" : "success",
        href: `/verification?module=${m.key}&status=PENDING`,
      })),
    },
  };
}

export function placementWidget(p: PlacementOverview): Widget {
  return {
    key: "placement-outcomes",
    title: "Placement outcomes",
    description: `${p.placedStudents} placed students · ${p.totalRecords} offer records`,
    href: "/placements",
    body: {
      kind: "bars",
      empty: "No placement records yet.",
      rows: p.byStatus.filter((s) => s.count > 0).map((s): BarRow => ({ key: s.status, label: PLACEMENT_STATUS_LABELS[s.status], value: s.count })),
    },
  };
}

export function verificationActivityWidget(v: VerificationOverview, title: string): Widget {
  const items: TimelineEntry[] = v.activity.slice(0, 8).map((a) => ({
    id: a.id,
    title: `${a.recordTitle}`,
    detail: `${a.from ? `${VERIFICATION_STATE_LABELS[a.from]} → ` : ""}${VERIFICATION_STATE_LABELS[a.to]} (${a.module === "events" ? "Achievement" : "Placement"})`,
    actor: a.actor,
    at: a.at.toISOString(),
    tone: a.to === "VERIFIED" ? "success" : a.to === "REJECTED" ? "error" : a.to === "CORRECTION_REQUESTED" ? "warning" : "info",
    href: a.route,
  }));
  return { key: "recent-activity", title, href: "/verification", body: { kind: "timeline", items, empty: "No verification activity yet." } };
}
