import type { ImportPreview, ImportRowOutcome } from "./types";

/** Escapes CSV and neutralises spreadsheet formulas (a leading = + - @ would execute in Excel). */
function cell(value: string): string {
  let text = value;
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** CSV of every row that did not import, with the original values so it can be fixed and re-uploaded. */
export function buildErrorReport(preview: ImportPreview, outcomes: ImportRowOutcome[] = []): string {
  const failedAtImport = new Map(outcomes.filter((o) => o.status === "failed").map((o) => [o.row, o.error ?? "Failed"]));
  const lines = [["Row", "Problems", ...preview.columns.map((c) => c.header)].map(cell).join(",")];
  for (const row of preview.rows) {
    const problems = row.errors.length
      ? row.errors.map((e) => `${e.field}: ${e.message}`).join("; ")
      : failedAtImport.get(row.row);
    if (!problems) continue;
    lines.push([String(row.row), problems, ...preview.columns.map((c) => row.cells[c.key] ?? "")].map(cell).join(","));
  }
  return `\uFEFF${lines.join("\r\n")}`;
}

export function downloadText(filename: string, text: string, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
