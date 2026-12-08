import { AppError } from "@/lib/errors/app-error";
import type { ImportCommitResult, ImportPreview, ImportRowOutcome, ImportRowPreview } from "./types";

export interface ValidatedRow<T> extends ImportRowPreview {
  /** Parsed, schema-validated input; null whenever `errors` is non-empty. */
  input: T | null;
}

export function toPreview<T>(columns: { key: string; header: string }[], rows: ValidatedRow<T>[]): ImportPreview {
  const invalid = rows.filter((r) => r.errors.length > 0).length;
  return {
    columns: columns.map(({ key, header }) => ({ key, header })),
    total: rows.length,
    valid: rows.length - invalid,
    invalid,
    rows: rows.map((r) => ({ row: r.row, label: r.label, cells: r.cells, errors: r.errors })),
  };
}

/** Flags every later occurrence of a value that must be unique within the file. */
export function markFileDuplicates<T>(
  rows: ValidatedRow<T>[],
  field: { header: string; value: (row: ValidatedRow<T>) => string | null },
) {
  const seen = new Map<string, number>();
  for (const row of rows) {
    const value = field.value(row);
    if (!value) continue;
    const key = value.toLowerCase();
    const first = seen.get(key);
    if (first === undefined) seen.set(key, row.row);
    else {
      row.errors.push({ field: field.header, message: `Duplicate of row ${first} in this file` });
      row.input = null;
    }
  }
}

/**
 * Creates the selected rows one by one. Each row is created by the owning module's normal create
 * function (its own authorization, validation and transaction), so one failure never leaves a
 * half-created record and never stops the remaining rows.
 */
export async function commitRows<T>(
  rows: ValidatedRow<T>[],
  selected: number[],
  create: (input: T) => Promise<unknown>,
): Promise<ImportCommitResult> {
  const byRow = new Map(rows.map((r) => [r.row, r]));
  const outcomes: ImportRowOutcome[] = [];
  for (const rowNumber of selected) {
    const row = byRow.get(rowNumber);
    if (!row) {
      outcomes.push({ row: rowNumber, label: `Row ${rowNumber}`, status: "failed", error: "Row not found in the uploaded file" });
      continue;
    }
    if (row.errors.length > 0 || !row.input) {
      outcomes.push({ row: row.row, label: row.label, status: "failed", error: row.errors.map((e) => `${e.field}: ${e.message}`).join("; ") });
      continue;
    }
    try {
      await create(row.input);
      outcomes.push({ row: row.row, label: row.label, status: "created" });
    } catch (err) {
      const message = err instanceof AppError ? err.message : "Unexpected error while creating this record";
      if (!(err instanceof AppError)) console.error("Bulk import row failed", err);
      outcomes.push({ row: row.row, label: row.label, status: "failed", error: message });
    }
  }
  return { outcomes };
}
