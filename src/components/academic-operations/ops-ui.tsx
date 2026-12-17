import { StatusBadge, type Status } from "@/components/shared/status-badge";
import { ApiClientError } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import { HEALTH_LABELS, type HealthStatus } from "@/modules/academic-operations/calc";
import type { LectureTypeValue } from "@/modules/academic-operations/engine";
import { CHANGE_ACTION_LABELS, STATUS_LABELS, TIMETABLE_STATE_LABELS, TYPE_LABELS, TYPE_SHORT, type LectureStatusValue, type TimetableState } from "@/modules/academic-operations/shared";
import { HelpLabel } from "./help-label";

export const apiMessage = (err: unknown, fallback: string) => (err instanceof ApiClientError ? err.message : fallback);

/** ISO yyyy-mm-dd → local Date (for DatePicker). */
export function isoToDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function dateToIso(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const dayFormat = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
export const formatDay = (iso: string) => dayFormat.format(new Date(`${iso}T00:00:00Z`));
const shortFormat = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" });
export const formatShort = (iso: string) => shortFormat.format(new Date(`${iso}T00:00:00Z`));

const LECTURE_STATUS: Record<LectureStatusValue, Status> = { SCHEDULED: "info", COMPLETED: "success", CANCELLED: "error", NOT_CONDUCTED: "warning" };
export const LectureStatusBadge = ({ status }: { status: LectureStatusValue }) => <StatusBadge status={LECTURE_STATUS[status]}>{STATUS_LABELS[status]}</StatusBadge>;

const HEALTH: Record<HealthStatus, Status> = { ON_TRACK: "success", ATTENTION: "warning", CRITICAL: "error", NOT_SCHEDULED: "neutral", NOT_PLANNED: "neutral" };
export const HealthBadge = ({ status }: { status: HealthStatus }) => <StatusBadge status={HEALTH[status]}>{HEALTH_LABELS[status]}</StatusBadge>;

export function TypeTag({ type, long }: { type: LectureTypeValue; long?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center rounded-md border px-1.5 text-xs font-semibold",
        type === "THEORY" ? "border-informational/40 text-informational" : "border-warning/40 text-warning",
      )}
      title={TYPE_LABELS[type]}
    >
      {long ? TYPE_LABELS[type] : TYPE_SHORT[type]}
    </span>
  );
}

export const ExtraTag = () => <span className="inline-flex h-5 items-center rounded-md border px-1.5 text-xs font-medium text-muted-foreground">Extra</span>;

export function ChangeActionBadge({ action }: { action: keyof typeof CHANGE_ACTION_LABELS }) {
  const status: Status = action === "CANCELLED" || action === "ISSUE_REPORTED" ? "error" : action === "COMPLETED" ? "success" : action === "CREATED" ? "info" : "neutral";
  return <StatusBadge status={status}>{CHANGE_ACTION_LABELS[action]}</StatusBadge>;
}

/** Horizontal meter; `segments` are drawn in order and should sum to at most `total`. */
export function Meter({
  total,
  segments,
  label,
  className,
}: {
  total: number;
  segments: { value: number; className: string }[];
  label: string;
  className?: string;
}) {
  return (
    <div className={cn("flex h-2 overflow-hidden rounded-md bg-muted", className)} role="img" aria-label={label}>
      {segments.map((s, i) => (
        <div key={i} className={s.className} style={{ width: `${total > 0 ? Math.min(100, (s.value / total) * 100) : 0}%` }} />
      ))}
    </div>
  );
}

const TIMETABLE_STATE: Record<TimetableState, Status> = { COMPLETE: "success", INCOMPLETE: "warning", INSUFFICIENT_CAPACITY: "error", NO_PLAN: "neutral" };
export const TimetableStateBadge = ({ state }: { state: TimetableState }) => <StatusBadge status={TIMETABLE_STATE[state]}>{TIMETABLE_STATE_LABELS[state]}</StatusBadge>;

export function StatGrid({ stats }: { stats: { label: string; value: string; hint?: string; help?: string }[] }) {
  return (
    <dl className="grid grid-cols-2 divide-x divide-y rounded-lg border bg-card sm:grid-cols-3 lg:grid-flow-col lg:auto-cols-fr lg:grid-cols-none lg:divide-y-0">
      {stats.map((s) => (
        <div key={s.label} className="px-4 py-3">
          <dt className="text-xs text-muted-foreground">{s.help ? <HelpLabel label={s.label} help={s.help} /> : s.label}</dt>
          <dd className="text-2xl font-semibold tabular-nums">{s.value}</dd>
          {s.hint && <p className="truncate text-xs text-muted-foreground">{s.hint}</p>}
        </div>
      ))}
    </dl>
  );
}

export function Section({ title, actions, children, className }: { title: string; actions?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-lg border bg-card", className)}>
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-2 border-b px-4 py-1.5">
        <h2 className="text-sm font-semibold">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

export const percent = (value: number | null) => (value === null ? "—" : `${Math.round(value)}%`);

/** One line per session: "T: topic" or "P: topic"; a line without a prefix uses the fallback type. */
export function parseSessionLines(text: string, fallback: LectureTypeValue): { type: LectureTypeValue; topic: string }[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const match = /^([TP])\s*[:\-|]\s*(.+)$/i.exec(line);
      if (!match) return { type: fallback, topic: line };
      return { type: match[1].toUpperCase() === "T" ? "THEORY" : "PRACTICAL", topic: match[2].trim() };
    });
}
