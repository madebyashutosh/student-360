import Link from "next/link";
import { StatusBadge } from "@/components/shared/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { VERIFICATION_STATES, VERIFICATION_STATE_BADGE, VERIFICATION_STATE_LABELS, type BreakdownRow, type CommonVerificationStatus } from "@/modules/verification/shared";

export const VerificationStateBadge = ({ status }: { status: CommonVerificationStatus }) => (
  <StatusBadge status={VERIFICATION_STATE_BADGE[status]}>{VERIFICATION_STATE_LABELS[status]}</StatusBadge>
);

export function BreakdownTable({ title, label, rows, hrefFor }: { title: string; label: string; rows: BreakdownRow[]; hrefFor?: (row: BreakdownRow) => string }) {
  return (
    <section className="rounded-lg border bg-card">
      <h2 className="border-b px-4 py-2.5 text-sm font-semibold">{title}</h2>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{label}</TableHead>
              {VERIFICATION_STATES.map((s) => (
                <TableHead key={s} className="text-right">{VERIFICATION_STATE_LABELS[s]}</TableHead>
              ))}
              <TableHead className="text-right">Total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={VERIFICATION_STATES.length + 2} className="h-16 text-center text-muted-foreground">Nothing to show.</TableCell>
              </TableRow>
            ) : (
              rows.map((r) => (
                <TableRow key={r.key}>
                  <TableCell className="max-w-56 truncate font-medium">
                    {hrefFor ? <Link href={hrefFor(r)} className="hover:underline focus-visible:ring-2 focus-visible:ring-ring">{r.label}</Link> : r.label}
                  </TableCell>
                  {VERIFICATION_STATES.map((s) => (
                    <TableCell key={s} className="text-right tabular-nums">{r.counts[s].toLocaleString()}</TableCell>
                  ))}
                  <TableCell className="text-right font-semibold tabular-nums">{r.total.toLocaleString()}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
