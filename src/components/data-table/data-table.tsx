"use client";

import { type RowData, type ReactTable } from "@tanstack/react-table";
import { cn } from "@/lib/utils";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { DataTableFeatures } from "./features";

/** Presentational table body: header, rows and an empty state. Table state lives in the caller. */
export function DataTable<TData extends RowData>({
  table,
  columnCount,
  empty,
  onRowClick,
  resizable = false,
}: {
  table: ReactTable<DataTableFeatures, TData>;
  columnCount: number;
  empty: React.ReactNode;
  onRowClick?: (row: TData) => void;
  /** Fixed column widths (from column size/minSize/maxSize), drag-to-resize handles and horizontal scrolling. */
  resizable?: boolean;
}) {
  const KEY_STEP = 16;
  const rows = table.getRowModel().rows;
  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table style={resizable ? { width: table.getTotalSize(), minWidth: "100%", tableLayout: "fixed" } : undefined}>
        <TableHeader>
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id} className="hover:bg-transparent">
              {group.headers.map((header) => (
                <TableHead
                  key={header.id}
                  colSpan={header.colSpan}
                  style={resizable ? { width: header.getSize() } : undefined}
                  className={cn(resizable && "overflow-hidden text-ellipsis")}
                >
                  {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                  {resizable && header.column.getCanResize() && (
                    <div
                      role="separator"
                      aria-orientation="vertical"
                      aria-label={`Resize ${header.column.id} column`}
                      aria-valuenow={header.getSize()}
                      aria-valuemin={header.column.columnDef.minSize}
                      aria-valuemax={header.column.columnDef.maxSize}
                      tabIndex={0}
                      onMouseDown={header.getResizeHandler()}
                      onTouchStart={header.getResizeHandler()}
                      onDoubleClick={() => header.column.resetSize()}
                      onKeyDown={(e) => {
                        const dir = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
                        if (!dir) return;
                        e.preventDefault();
                        const id = header.column.id;
                        const { minSize = 20, maxSize = Number.MAX_SAFE_INTEGER } = header.column.columnDef;
                        const next = Math.min(maxSize, Math.max(minSize, header.getSize() + dir * KEY_STEP));
                        table.setColumnSizing((prev) => ({ ...prev, [id]: next }));
                      }}
                      className={cn(
                        "absolute top-0 right-0 z-10 h-full w-2 cursor-col-resize touch-none select-none outline-none transition-colors hover:bg-informational/40 focus-visible:bg-informational/60",
                        header.column.getIsResizing() && "bg-informational",
                      )}
                    />
                  )}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {rows.length ? (
            rows.map((row) => (
              <TableRow
                key={row.id}
                data-state={row.getIsSelected() ? "selected" : undefined}
                className={onRowClick ? "cursor-pointer" : undefined}
                onClick={onRowClick ? () => onRowClick(row.original) : undefined}
              >
                {row.getVisibleCells().map((cell) => (
                  <TableCell key={cell.id} className={cn(resizable && "max-w-none")}>
                    <table.FlexRender cell={cell} />
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={columnCount} className="h-32 text-center">
                {empty}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
