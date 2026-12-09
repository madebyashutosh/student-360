import ExcelJS from "exceljs";
import { AppError } from "@/lib/errors/app-error";
import { MARKS_IMPORT_LIMITS } from "./shared";

export interface ParsedTable {
  headers: string[];
  /** Data rows aligned to `headers`; blank rows are dropped but `rowNumbers` keeps the file position. */
  rows: string[][];
  rowNumbers: number[];
}

/** RFC 4180 parser with quoted fields, escaped quotes, embedded newlines and a sniffed delimiter. */
export function parseCsv(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, "");
  const firstLine = source.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = [",", ";", "\t"].reduce((best, d) => (firstLine.split(d).length > firstLine.split(best).length ? d : best), ",");

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && source[i + 1] === "\n") i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "object") {
    if ("richText" in value) return value.richText.map((part) => part.text).join("").trim();
    if ("result" in value) return value.result === undefined ? "" : cellText(value.result as ExcelJS.CellValue);
    if ("text" in value) return typeof value.text === "string" ? value.text.trim() : cellText(value.text as ExcelJS.CellValue);
    return "";
  }
  return String(value).trim();
}

export interface TableLimits {
  maxRows: number;
  extensions: readonly string[];
}

async function readWorkbook(buffer: Buffer, limits: TableLimits): Promise<string[][]> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer as unknown as ArrayBuffer); // exceljs types predate Node's generic Buffer
  } catch {
    throw AppError.validation("This Excel file could not be read. Save it as .xlsx or export it as CSV and try again.");
  }
  const sheet = wb.worksheets.find((s) => s.state === "visible" && s.rowCount > 0 && !["Instructions", "Lists"].includes(s.name));
  if (!sheet) throw AppError.validation("The workbook has no data sheet");
  const rows: string[][] = [];
  const last = Math.min(sheet.rowCount, limits.maxRows + 1);
  const width = sheet.columnCount;
  for (let r = 1; r <= last; r += 1) {
    const row = sheet.getRow(r);
    rows.push(Array.from({ length: width }, (_, c) => cellText(row.getCell(c + 1).value)));
  }
  return rows;
}

/** Reads a .xlsx or .csv file into a header row plus data rows. Limits default to the marks import's. */
export async function parseTable(fileName: string, buffer: Buffer, limits: TableLimits = MARKS_IMPORT_LIMITS): Promise<ParsedTable> {
  const name = fileName.toLowerCase();
  if (name.endsWith(".xls")) {
    throw AppError.validation("Legacy .xls files are not supported. Open the file and save it as .xlsx or .csv, then upload it again.");
  }
  if (!limits.extensions.some((ext) => name.endsWith(ext))) {
    throw AppError.validation("Upload an Excel (.xlsx) or CSV (.csv) file");
  }
  const all = name.endsWith(".csv") ? parseCsv(buffer.toString("utf8")) : await readWorkbook(buffer, limits);
  const headerIndex = all.findIndex((r) => r.some((c) => c.trim() !== ""));
  if (headerIndex < 0) throw AppError.validation("The file is empty");

  const used = new Map<string, number>();
  const headers = all[headerIndex].map((h, i) => {
    const base = h.replace(/\*/g, "").trim() || `Column ${i + 1}`;
    const seen = used.get(base.toLowerCase()) ?? 0;
    used.set(base.toLowerCase(), seen + 1);
    return seen ? `${base} (${seen + 1})` : base;
  });

  const rows: string[][] = [];
  const rowNumbers: number[] = [];
  all.slice(headerIndex + 1).forEach((r, offset) => {
    const cells = headers.map((_, i) => (r[i] ?? "").trim());
    if (cells.every((c) => c === "")) return;
    rows.push(cells);
    rowNumbers.push(headerIndex + offset + 2);
  });
  if (rows.length === 0) throw AppError.validation("The file has no data rows");
  if (rows.length > limits.maxRows) {
    throw AppError.validation(`A file can contain at most ${limits.maxRows} rows. Split it into smaller files.`);
  }
  return { headers, rows, rowNumbers };
}
