"use client";

import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { useMemo, useState } from "react";
import { StatusBadge } from "@/components/shared/status-badge";
import { toneStatus } from "@/components/dashboard/tone";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import type { TableCell as Cell, TableColumn, TableRow as Row } from "@/modules/dashboard/shared";

const textOf = (c: Cell | undefined): string => (c === undefined ? "" : typeof c === "object" ? c.text : String(c));
const sortOf = (c: Cell | undefined): string | number => {
  if (c === undefined) return "";
  if (typeof c === "object") return c.sort ?? c.text;
  return c;
};

/** Dense, sortable, filterable table over rows prepared on the server (already scoped). */
export function DashboardTable({ columns, rows, filterable, empty }: { columns: TableColumn[]; rows: Row[]; filterable?: boolean; empty: string }) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    let out = q ? rows.filter((r) => columns.some((c) => textOf(r.cells[c.key]).toLowerCase().includes(q))) : rows;
    if (sort) {
      const { key, dir } = sort;
      out = [...out].sort((a, b) => {
        const x = sortOf(a.cells[key]);
        const y = sortOf(b.cells[key]);
        if (typeof x === "number" && typeof y === "number") return (x - y) * dir;
        return String(x).localeCompare(String(y), undefined, { numeric: true }) * dir;
      });
    }
    return out;
  }, [rows, columns, query, sort]);

  if (!rows.length) return <p className="px-4 py-6 text-sm text-muted-foreground">{empty}</p>;

  return (
    <div>
      {filterable && (
        <div className="border-b p-2">
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter rows…" aria-label="Filter rows" className="h-8" />
        </div>
      )}
      <Table>
        <TableHeader>
          <TableRow>
            {columns.map((c) => {
              const active = sort?.key === c.key;
              const Icon = !active ? ArrowUpDown : sort.dir === 1 ? ArrowUp : ArrowDown;
              return (
                <TableHead key={c.key} className={cn(c.align === "right" && "text-right")} aria-sort={active ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
                  {c.sortable ? (
                    <button
                      type="button"
                      onClick={() => setSort(active && sort.dir === -1 ? null : { key: c.key, dir: active ? -1 : 1 })}
                      className={cn("inline-flex items-center gap-1 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring", c.align === "right" && "flex-row-reverse")}
                    >
                      {c.label}
                      <Icon className={cn("size-3", !active && "text-muted-foreground")} aria-hidden />
                    </button>
                  ) : (
                    c.label
                  )}
                </TableHead>
              );
            })}
          </TableRow>
        </TableHeader>
        <TableBody>
          {visible.length === 0 ? (
            <TableRow>
              <TableCell colSpan={columns.length} className="py-6 text-center text-muted-foreground">
                No rows match “{query}”.
              </TableCell>
            </TableRow>
          ) : (
            visible.map((r) => (
              <TableRow key={r.id}>
                {columns.map((c, i) => {
                  const cell = r.cells[c.key];
                  const body =
                    typeof cell === "object" && cell.tone ? <StatusBadge status={toneStatus(cell.tone)}>{cell.text}</StatusBadge> : textOf(cell);
                  return (
                    <TableCell key={c.key} className={cn("max-w-64 truncate", c.align === "right" && "text-right tabular-nums")}>
                      {i === 0 && r.href ? (
                        <Link href={r.href} className="font-medium hover:underline focus-visible:underline">
                          {body}
                        </Link>
                      ) : (
                        body
                      )}
                    </TableCell>
                  );
                })}
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}
