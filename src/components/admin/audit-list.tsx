import { AUDIT_ACTION_LABELS, type AuditAction, type AuditEntryView } from "@/modules/audit/shared";
import { formatDateTime } from "@/lib/utils";

export function AuditList({ entries, empty }: { entries: AuditEntryView[]; empty: string }) {
  if (entries.length === 0) return <p className="px-4 py-6 text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="divide-y">
      {entries.map((e) => (
        <li key={e.id} className="flex flex-col gap-0.5 px-4 py-2.5 text-sm">
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate font-medium">
              {AUDIT_ACTION_LABELS[e.action as AuditAction] ?? e.action}
            </span>
            <time dateTime={e.createdAt.toISOString()} className="shrink-0 text-xs text-muted-foreground">
              {formatDateTime(e.createdAt)}
            </time>
          </div>
          <p className="truncate text-xs text-muted-foreground">
            {e.summary}
            {e.actorLabel ? ` · by ${e.actorLabel}` : ""}
          </p>
        </li>
      ))}
    </ul>
  );
}
