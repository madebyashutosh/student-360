import Link from "next/link";
import { StatusBadge } from "@/components/shared/status-badge";
import { RECOGNITION_STATUS_BADGE, RECOGNITION_STATUS_LABELS, type RecognitionStatus } from "@/modules/recognition/shared";

export { Panel, errorMessage } from "@/components/mentoring/mentoring-ui";
export { StatGrid } from "@/components/events/events-ui";

export const RecognitionStatusBadge = ({ status }: { status: RecognitionStatus }) => <StatusBadge status={RECOGNITION_STATUS_BADGE[status]}>{RECOGNITION_STATUS_LABELS[status]}</StatusBadge>;

/** Student name linking to the Recognition tab of the profile, with the institutional ID underneath. */
export function StudentLink({ student }: { student: { id: string; name: string; institutionalId: string | null } }) {
  return (
    <div className="min-w-0">
      <Link href={`/students/${student.id}?tab=recognition`} className="block truncate font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring">{student.name}</Link>
      <span className="block truncate font-mono text-xs text-muted-foreground">{student.institutionalId ?? "—"}</span>
    </div>
  );
}
