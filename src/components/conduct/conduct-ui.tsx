import Link from "next/link";
import { StatusBadge } from "@/components/shared/status-badge";
import { CASE_STATUS_BADGE, CASE_STATUS_LABELS, FINDING_BADGE, FINDING_LABELS, type ConductCaseStatus, type ConductFinding } from "@/modules/conduct/shared";

export { Panel, errorMessage } from "@/components/mentoring/mentoring-ui";
export { StatGrid } from "@/components/events/events-ui";

export const CaseStatusBadge = ({ status }: { status: ConductCaseStatus }) => <StatusBadge status={CASE_STATUS_BADGE[status]}>{CASE_STATUS_LABELS[status]}</StatusBadge>;
export const FindingBadge = ({ finding }: { finding: ConductFinding }) => <StatusBadge status={FINDING_BADGE[finding]}>{FINDING_LABELS[finding]}</StatusBadge>;

/** Case ID as a link to the confidential case page. */
export const CaseLink = ({ id, caseNumber }: { id: string; caseNumber: string }) => (
  <Link href={`/conduct/cases/${id}`} className="font-mono text-sm font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring">{caseNumber}</Link>
);

/** Student name and institutional ID. Links to the profile, which never contains conduct records. */
export function StudentCell({ student }: { student: { id: string; name: string; institutionalId: string | null } }) {
  return (
    <div className="min-w-0">
      <Link href={`/students/${student.id}`} className="block truncate font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring">{student.name}</Link>
      <span className="block truncate font-mono text-xs text-muted-foreground">{student.institutionalId ?? "—"}</span>
    </div>
  );
}
