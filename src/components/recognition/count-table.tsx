import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { CountRow } from "@/modules/recognition/shared";
import { Panel } from "./recognition-ui";

/** Counts with a bar showing each row's share. Used for category, department, batch and year views. */
export function CountTable({ title, label, rows, limit, empty = "No recognitions yet.", countLabel = "Recognitions" }: { title: string; label: string; rows: CountRow[]; limit?: number; empty?: string; countLabel?: string }) {
  const shown = limit ? rows.slice(0, limit) : rows;
  const max = Math.max(1, ...rows.map((r) => r.count));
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
                <TableHead className="w-28 text-right">{countLabel}</TableHead>
                <TableHead className="hidden w-40 sm:table-cell"><span className="sr-only">Share</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((r) => (
                <TableRow key={r.key}>
                  <TableCell className="max-w-56 truncate">{r.label}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.count.toLocaleString()}</TableCell>
                  <TableCell className="hidden sm:table-cell"><div className="h-1.5 rounded-sm bg-muted" aria-hidden><div className="h-full rounded-sm bg-informational" style={{ width: `${(r.count / max) * 100}%` }} /></div></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {limit && rows.length > limit && <p className="border-t px-4 py-2 text-xs text-muted-foreground">Showing the top {limit} of {rows.length.toLocaleString()}.</p>}
        </>
      )}
    </Panel>
  );
}
