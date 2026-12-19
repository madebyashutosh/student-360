import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { CountRow } from "@/modules/placements/shared";
import { Panel } from "./placements-ui";

/** Records vs. unique placed students, with a bar showing the record share. Used for year, department and company views. */
export function BreakdownTable({ title, label, rows, limit, empty = "No records yet." }: { title: string; label: string; rows: CountRow[]; limit?: number; empty?: string }) {
  const shown = limit ? rows.slice(0, limit) : rows;
  const max = Math.max(1, ...rows.map((r) => r.records));
  return (
    <Panel title={title}>
      {rows.length === 0 ? (
        <p className="p-4 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{label}</TableHead>
                <TableHead className="w-24 text-right">Records</TableHead>
                <TableHead className="w-32 text-right">Placed students</TableHead>
                <TableHead className="hidden w-40 sm:table-cell"><span className="sr-only">Share of records</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((r) => (
                <TableRow key={r.key}>
                  <TableCell className="max-w-56 truncate">{r.label}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.records.toLocaleString()}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.students.toLocaleString()}</TableCell>
                  <TableCell className="hidden sm:table-cell"><div className="h-1.5 rounded-sm bg-muted" aria-hidden><div className="h-full rounded-sm bg-informational" style={{ width: `${(r.records / max) * 100}%` }} /></div></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {limit && rows.length > limit && <p className="border-t px-4 py-2 text-xs text-muted-foreground">Showing the top {limit} of {rows.length.toLocaleString()}. Use the filters on Placed students to see the rest.</p>}
        </>
      )}
    </Panel>
  );
}

/** Counts per status, including zeros, so a missing status is never mistaken for a hidden one. */
export function StatusBreakdown({ title, rows }: { title: string; rows: { label: string; count: number; badge: React.ReactNode }[] }) {
  return (
    <Panel title={title}>
      <ul className="divide-y">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center justify-between gap-2 px-4 py-2 text-sm">
            {r.badge}
            <span className="tabular-nums">{r.count.toLocaleString()}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
