import Link from "next/link";
import { FileText } from "lucide-react";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatDate } from "@/lib/utils";
import {
  PLACEMENT_STATUS_BADGE,
  PLACEMENT_STATUS_LABELS,
  VERIFICATION_BADGE,
  VERIFICATION_LABELS,
  type DocumentView,
  type PlacementStatus,
  type PlacementVerificationStatus,
} from "@/modules/placements/shared";

export { Panel, errorMessage } from "@/components/mentoring/mentoring-ui";
export { StatGrid, formatBytes } from "@/components/events/events-ui";

export const PlacementStatusBadge = ({ status }: { status: PlacementStatus }) => <StatusBadge status={PLACEMENT_STATUS_BADGE[status]}>{PLACEMENT_STATUS_LABELS[status]}</StatusBadge>;
export const VerificationBadge = ({ status }: { status: PlacementVerificationStatus }) => <StatusBadge status={VERIFICATION_BADGE[status]}>{VERIFICATION_LABELS[status]}</StatusBadge>;

/** Annual CTC in lakhs; a dash when the value is hidden or not recorded. */
export const formatCtc = (lpa: number | null) => (lpa === null ? "—" : `₹${lpa.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })} LPA`);

/** Student name linking to the Placement tab of the profile, with the institutional ID underneath. */
export function StudentLink({ student }: { student: { id: string; name: string; institutionalId: string | null } }) {
  return (
    <div className="min-w-0">
      <Link href={`/students/${student.id}?tab=placement`} className="block truncate font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring">{student.name}</Link>
      <span className="block truncate font-mono text-xs text-muted-foreground">{student.institutionalId ?? "—"}</span>
    </div>
  );
}

/** Read-only document list. Links go through the authenticated document route, never to storage. */
export function DocumentList({ documents, action }: { documents: DocumentView[]; action?: (d: DocumentView) => React.ReactNode }) {
  if (documents.length === 0) return <p className="text-sm text-muted-foreground">No supporting documents attached.</p>;
  return (
    <ul className="divide-y rounded-md border">
      {documents.map((d) => (
        <li key={d.id} className="flex items-center justify-between gap-2 px-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <div className="min-w-0">
              <a href={d.href} target="_blank" rel="noopener noreferrer" className={`block truncate text-sm font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring ${d.removedAt ? "text-muted-foreground line-through" : ""}`}>{d.fileName}</a>
              <p className="truncate text-xs text-muted-foreground">
                {Math.max(1, Math.round(d.size / 1024))} KB · {formatDate(d.uploadedAt)}{d.uploadedBy ? ` · ${d.uploadedBy.name}` : ""}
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
