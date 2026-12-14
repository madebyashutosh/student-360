import { History } from "lucide-react";
import { AuditList } from "@/components/admin/audit-list";
import type { AuditEntryView } from "@/modules/audit/shared";

/** Standard History section: audit entries for one entity or module. */
export function HistoryPanel({ entries }: { entries: AuditEntryView[] }) {
  return (
    <section className="rounded-lg border bg-card" aria-labelledby="hist">
      <h2 id="hist" className="flex items-center gap-2 border-b px-4 py-2 text-sm font-semibold"><History className="size-4 text-muted-foreground" aria-hidden /> History</h2>
      <AuditList entries={entries} empty="No changes recorded yet." />
    </section>
  );
}
