import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { recordAudit } from "@/modules/audit";
import { auditActor, authorizeAttendance } from "./scope";
import { getAttendanceReport, getEligibilityReport, type ReportGroup } from "./summary";
import { ELIGIBILITY_LABELS, type AttendanceFilters } from "./shared";

/** Spreadsheet formula injection guard: a leading = + - @ would be run as a formula by Excel. */
const cell = (value: string | number | null | undefined): string => {
  const text = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export const toCsv = (header: string[], rows: (string | number | null | undefined)[][]): string =>
  `\uFEFF${[header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n")}\r\n`;

const pct = (v: number | null) => (v === null ? "" : v.toFixed(2));

async function audit(actor: Actor, label: string, filters: AttendanceFilters, rows: number) {
  await prisma.$transaction((tx) =>
    recordAudit(tx, {
      actor: auditActor(actor),
      action: "ATTENDANCE_EXPORTED",
      targetType: "ATTENDANCE",
      targetLabel: label,
      summary: `Exported ${label} (${rows} rows)`,
      changes: { filters },
    }),
  );
}

/** CSV of the eligibility list. Needs the Export action; every export is audit-logged. */
export async function exportEligibilityCsv(actor: Actor, filters: AttendanceFilters, view: "subject" | "semester"): Promise<{ fileName: string; body: string }> {
  await authorizeAttendance(actor, "EXPORT", "attendance:read", {});
  const report = await getEligibilityReport(actor, filters, view);
  await audit(actor, `${view}-wise eligibility`, filters, report.rows.length);
  const body = toCsv(
    ["Student ID", "Name", "Program", "Admission year", "Section", "Semester", ...(view === "subject" ? ["Subject"] : []), "Attended", "Conducted", "Percentage", "Threshold", "Eligibility"],
    report.rows.map((r) => [r.institutionalId, r.name, r.program, r.admissionYear, r.section, r.semester, ...(view === "subject" ? [r.subjectCode] : []), r.attended, r.conducted, pct(r.percent), pct(r.threshold), ELIGIBILITY_LABELS[r.status]]),
  );
  return { fileName: `attendance-eligibility-${view}.csv`, body };
}

export async function exportReportCsv(actor: Actor, filters: AttendanceFilters, groupBy: ReportGroup): Promise<{ fileName: string; body: string }> {
  await authorizeAttendance(actor, "EXPORT", "attendance:read", {});
  const report = await getAttendanceReport(actor, filters, groupBy);
  await audit(actor, `${groupBy}-wise attendance report`, filters, report.rows.length);
  const body = toCsv(
    [groupBy[0].toUpperCase() + groupBy.slice(1), "Students", "Attended", "Conducted", "Percentage", "Eligible", "Below threshold", "Not yet evaluated"],
    report.rows.map((r) => [r.group, r.students, r.attended, r.conducted, pct(r.percent), r.eligible, r.below, r.notEvaluated]),
  );
  return { fileName: `attendance-report-by-${groupBy}.csv`, body };
}
