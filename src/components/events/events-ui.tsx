import { FileText, Paperclip } from "lucide-react";
import Link from "next/link";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatDate } from "@/lib/utils";
import {
  ACHIEVEMENT_CATEGORY_LABELS,
  ACHIEVEMENT_LEVEL_LABELS,
  EVENT_CATEGORY_LABELS,
  EVENT_STATUS_BADGE,
  EVENT_STATUS_LABELS,
  VERIFICATION_STATUS_BADGE,
  VERIFICATION_STATUS_LABELS,
  type AchievementCategory,
  type AchievementLevel,
  type DocumentView,
  type EventCategory,
  type EventStatus,
  type StudentRef,
  type VerificationStatus,
} from "@/modules/events/shared";

export { Panel, errorMessage } from "@/components/mentoring/mentoring-ui";

export const VerificationBadge = ({ status }: { status: VerificationStatus }) => <StatusBadge status={VERIFICATION_STATUS_BADGE[status]}>{VERIFICATION_STATUS_LABELS[status]}</StatusBadge>;
export const EventStatusBadge = ({ status }: { status: EventStatus }) => <StatusBadge status={EVENT_STATUS_BADGE[status]}>{EVENT_STATUS_LABELS[status]}</StatusBadge>;
export const EventCategoryLabel = ({ category }: { category: EventCategory }) => <span>{EVENT_CATEGORY_LABELS[category]}</span>;
export const AchievementCategoryLabel = ({ category }: { category: AchievementCategory }) => <span>{ACHIEVEMENT_CATEGORY_LABELS[category]}</span>;
export const LevelLabel = ({ level }: { level: AchievementLevel }) => <span>{ACHIEVEMENT_LEVEL_LABELS[level]}</span>;

/** Student name linking to the Events & Achievements tab of the profile, with the institutional ID underneath. */
export function StudentLink({ student }: { student: StudentRef }) {
  return (
    <div className="min-w-0">
      <Link href={`/students/${student.id}?tab=events`} className="block truncate font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring">{student.name}</Link>
      <span className="block truncate font-mono text-xs text-muted-foreground">{student.institutionalId ?? "—"}</span>
    </div>
  );
}

export const formatBytes = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/** Read-only document list. Links go through the authenticated document route, never to storage. */
export function DocumentList({ documents, empty = "No documents attached.", action }: { documents: DocumentView[]; empty?: string; action?: (d: DocumentView) => React.ReactNode }) {
  if (documents.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="divide-y rounded-md border">
      {documents.map((d) => (
        <li key={d.id} className="flex items-center justify-between gap-2 px-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
          <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <div className="min-w-0">
            <a href={d.href} target="_blank" rel="noopener noreferrer" className={`block truncate text-sm font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring ${d.removedAt ? "text-muted-foreground line-through" : ""}`}>{d.fileName}</a>
            <p className="truncate text-xs text-muted-foreground">
              {formatBytes(d.size)} · {formatDate(d.uploadedAt)}{d.uploadedBy ? ` · ${d.uploadedBy.name}` : ""}
              {d.removedAt ? ` · removed ${formatDate(d.removedAt)}` : ""}
            </p>
          </div>
          </div>
          {action?.(d)}
        </li>
      ))}
    </ul>
  );
}

export const DocCount = ({ count }: { count: number }) =>
  count > 0 ? <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Paperclip className="size-3" aria-hidden />{count}</span> : <span className="text-xs text-muted-foreground">—</span>;

export function StatGrid({ stats }: { stats: { label: string; value: number | string; hint?: string }[] }) {
  return (
    <dl className="grid grid-cols-2 divide-x divide-y rounded-lg border bg-card sm:grid-cols-4 [&>div]:min-w-0">
      {stats.map((s) => (
        <div key={s.label} className="px-4 py-3">
          <dt className="truncate text-xs text-muted-foreground">{s.label}</dt>
          <dd className="text-2xl font-semibold tabular-nums">{typeof s.value === "number" ? s.value.toLocaleString() : s.value}</dd>
          {s.hint && <p className="truncate text-xs text-muted-foreground">{s.hint}</p>}
        </div>
      ))}
    </dl>
  );
}
