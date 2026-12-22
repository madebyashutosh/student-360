import { CalendarCheck, CircleDot, ClipboardList, MessageSquare, UserCheck, UserMinus } from "lucide-react";
import Link from "next/link";
import { StatusBadge } from "@/components/shared/status-badge";
import { ApiClientError } from "@/lib/api/client";
import { formatDate, formatDateTime } from "@/lib/utils";
import {
  CATEGORY_LABELS,
  FOLLOW_UP_STATE_BADGE,
  FOLLOW_UP_STATE_LABELS,
  PRIORITY_BADGE,
  PRIORITY_LABELS,
  STATUS_BADGE,
  STATUS_LABELS,
  type FollowUpState,
  type InterventionCategory,
  type InterventionPriority,
  type InterventionStatus,
  type StudentRef,
  type TimelineItem,
  type TimelineKind,
} from "@/modules/mentoring/shared";

export const errorMessage = (err: unknown, fallback: string) => (err instanceof ApiClientError ? err.message : fallback);

export const InterventionStatusBadge = ({ status }: { status: InterventionStatus }) => <StatusBadge status={STATUS_BADGE[status]}>{STATUS_LABELS[status]}</StatusBadge>;
export const PriorityBadge = ({ priority }: { priority: InterventionPriority }) => <StatusBadge status={PRIORITY_BADGE[priority]}>{PRIORITY_LABELS[priority]}</StatusBadge>;
export const FollowUpBadge = ({ state }: { state: FollowUpState }) => <StatusBadge status={FOLLOW_UP_STATE_BADGE[state]}>{FOLLOW_UP_STATE_LABELS[state]}</StatusBadge>;
export const CategoryLabel = ({ category }: { category: InterventionCategory }) => <span>{CATEGORY_LABELS[category]}</span>;

/** Student name linking to the profile, with the institutional ID underneath. */
export function StudentCell({ student, href = `/students/${student.id}?tab=mentoring` }: { student: StudentRef; href?: string }) {
  return (
    <div className="min-w-0">
      <Link href={href} className="block truncate font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring">{student.name}</Link>
      <span className="block truncate font-mono text-xs text-muted-foreground">{student.institutionalId ?? "—"}</span>
    </div>
  );
}

export const studentContext = (s: StudentRef) => [s.department, `Batch ${s.admissionYear}`, s.semester ? `Sem ${s.semester}` : null].filter(Boolean).join(" · ");

const ICONS: Record<TimelineKind, typeof CircleDot> = {
  ASSIGNED: UserCheck,
  ASSIGNMENT_ENDED: UserMinus,
  SESSION: MessageSquare,
  INTERVENTION_OPENED: ClipboardList,
  INTERVENTION_STATUS: CircleDot,
  FOLLOW_UP_SET: CalendarCheck,
  FOLLOW_UP_DONE: CalendarCheck,
};

/** Chronological history. Items carry titles and short general excerpts only, never confidential notes. */
export function MentoringTimeline({ items }: { items: TimelineItem[] }) {
  return (
    <ol>
      {items.map((e) => {
        const Icon = ICONS[e.kind];
        return (
          <li key={e.id} className="relative flex gap-3 pb-5 last:pb-0">
            <span aria-hidden className="absolute top-7 bottom-0 left-3.5 w-px bg-border" />
            <span className="z-10 flex size-7 shrink-0 items-center justify-center rounded-md border bg-card text-muted-foreground"><Icon className="size-3.5" /></span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{e.title}</p>
              {e.detail && <p className="line-clamp-2 text-sm text-muted-foreground">{e.detail}</p>}
              <p className="text-xs text-muted-foreground"><time dateTime={e.at.toISOString()}>{formatDateTime(e.at)}</time>{e.actor ? ` · by ${e.actor}` : ""}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function Panel({ title, actions, children, className }: { title: string; actions?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 rounded-lg border bg-card ${className ?? ""}`}>
      <div className="flex min-h-10 items-center justify-between gap-2 border-b px-4 py-1.5">
        <h2 className="text-sm font-semibold">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

export const dueText = (d: Date) => formatDate(d);

/** A labelled block of free text that is only rendered when present. */
export function TextBlock({ label, children }: { label: string; children: string | null | undefined }) {
  if (!children) return null;
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm whitespace-pre-wrap">{children}</dd>
    </div>
  );
}
