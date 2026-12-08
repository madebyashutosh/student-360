import ExcelJS from "exceljs";
import { AppError } from "@/lib/errors/app-error";
import { IMPORT_LIMITS } from "./types";

export interface TemplateColumn {
  key: string;
  header: string;
  required: boolean;
  width: number;
  description: string;
  /** Accepted values / format, shown on the Instructions sheet. */
  accepted: string;
  /** Dropdown source. Non-strict lists only warn on other values (e.g. combinations or new batches). */
  list?: { values: string[]; strict: boolean };
}

export interface TemplateSpec {
  columns: TemplateColumn[];
  examples: Record<string, string | number>[];
  notes: string[];
}

const DATA_SHEET = "Data";
const INSTRUCTIONS_SHEET = "Instructions";
const LISTS_SHEET = "Lists";
const MAX_SCANNED_ROWS = 20_000;

const columnLetter = (index: number) => {
  let n = index;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
};

const headerLabel = (c: TemplateColumn) => (c.required ? `${c.header} *` : c.header);
const normalise = (s: string) => s.replace(/\*/g, "").replace(/\s+/g, " ").trim().toLowerCase();

export async function buildTemplate(spec: TemplateSpec): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Student 360";
  const data = wb.addWorksheet(DATA_SHEET, { views: [{ state: "frozen", ySplit: 1 }] });
  const guide = wb.addWorksheet(INSTRUCTIONS_SHEET);
  const lists = wb.addWorksheet(LISTS_SHEET, { state: "hidden" });

  data.columns = spec.columns.map((c) => ({ header: headerLabel(c), key: c.key, width: c.width }));
  const header = data.getRow(1);
  header.height = 24;
  header.eachCell((cell, col) => {
    const required = spec.columns[col - 1]?.required;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: required ? "FF1F2937" : "FF6B7280" } };
    cell.alignment = { vertical: "middle", horizontal: "left" };
  });

  // Text format everywhere so IDs, phone numbers and dates are never reinterpreted by Excel.
  spec.columns.forEach((_, i) => {
    data.getColumn(i + 1).numFmt = "@";
  });

  spec.examples.forEach((example, r) => {
    const row = data.getRow(r + 2);
    spec.columns.forEach((c, i) => {
      const value = example[c.key];
      const cell = row.getCell(i + 1);
      cell.value = value === undefined ? null : String(value);
      cell.font = { italic: true, color: { argb: "FF6B7280" } };
    });
  });

  // Dropdown values live on a hidden sheet, one column per list.
  let listColumn = 0;
  spec.columns.forEach((c, i) => {
    if (!c.list || c.list.values.length === 0) return;
    listColumn += 1;
    const letter = columnLetter(listColumn);
    lists.getCell(`${letter}1`).value = c.header;
    c.list.values.forEach((v, r) => {
      lists.getCell(`${letter}${r + 2}`).value = v;
    });
    const range = `${LISTS_SHEET}!$${letter}$2:$${letter}$${c.list.values.length + 1}`;
    for (let r = 2; r <= IMPORT_LIMITS.maxRows + 1; r += 1) {
      const cell = data.getCell(r, i + 1);
      cell.numFmt = "@";
      cell.dataValidation = {
        type: "list",
        allowBlank: true,
        formulae: [range],
        showErrorMessage: true,
        errorStyle: c.list.strict ? "stop" : "warning",
        errorTitle: c.header,
        error: c.list.strict ? `Choose one of the listed ${c.header.toLowerCase()} values.` : "This value is not in the list. Continue only if it is correct.",
      };
    }
  });

  guide.columns = [
    { header: "Field", key: "field", width: 28 },
    { header: "Required", key: "required", width: 12 },
    { header: "Description", key: "description", width: 54 },
    { header: "Accepted values / format", key: "accepted", width: 54 },
  ];
  guide.getRow(1).font = { bold: true };
  spec.columns.forEach((c) =>
    guide.addRow({ field: c.header, required: c.required ? "Yes" : "No", description: c.description, accepted: c.accepted }),
  );
  guide.addRow({});
  guide.addRow({ field: "How to import" }).font = { bold: true };
  spec.notes.forEach((n) => guide.addRow({ field: n }));
  guide.views = [{ state: "frozen", ySplit: 1 }];
  guide.eachRow((row) => {
    row.alignment = { vertical: "top", wrapText: true };
  });

  return Buffer.from(await wb.xlsx.writeBuffer());
}

function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "object") {
    if ("richText" in value) return value.richText.map((part) => part.text).join("").trim();
    if ("result" in value) return value.result === undefined ? "" : cellText(value.result);
    if ("text" in value) return typeof value.text === "string" ? value.text.trim() : cellText(value.text);
    return ""; // error values
  }
  return String(value).trim();
}

export interface ParsedRow {
  row: number;
  cells: Record<string, string>;
}

/** Reads the Data sheet by header name, so column order and extra columns do not matter. */
export async function readSheet(buffer: Buffer, columns: TemplateColumn[]): Promise<ParsedRow[]> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer as unknown as ArrayBuffer); // exceljs types predate Node's generic Buffer
  } catch {
    throw AppError.validation("This file could not be read. Use the downloaded template and save it as .xlsx.");
  }
  const sheet =
    wb.getWorksheet(DATA_SHEET) ?? wb.worksheets.find((s) => ![INSTRUCTIONS_SHEET, LISTS_SHEET].includes(s.name));
  if (!sheet) throw AppError.validation("The workbook has no data sheet");

  const byHeader = new Map<string, number>();
  sheet.getRow(1).eachCell((cell, col) => {
    const name = normalise(cellText(cell.value));
    if (name && !byHeader.has(name)) byHeader.set(name, col);
  });
  const missing = columns.filter((c) => c.required && !byHeader.has(normalise(c.header)));
  if (missing.length) {
    throw AppError.validation(
      `Missing required column${missing.length > 1 ? "s" : ""}: ${missing.map((c) => c.header).join(", ")}. Download the template again.`,
    );
  }

  const rows: ParsedRow[] = [];
  const last = Math.min(sheet.rowCount, MAX_SCANNED_ROWS);
  for (let r = 2; r <= last; r += 1) {
    const row = sheet.getRow(r);
    const cells: Record<string, string> = {};
    let any = false;
    for (const c of columns) {
      const col = byHeader.get(normalise(c.header));
      const text = col ? cellText(row.getCell(col).value) : "";
      cells[c.key] = text;
      if (text) any = true;
    }
    if (!any) continue;
    rows.push({ row: r, cells });
    if (rows.length > IMPORT_LIMITS.maxRows) {
      throw AppError.validation(`A file can contain at most ${IMPORT_LIMITS.maxRows} rows. Split it into smaller files.`);
    }
  }
  if (rows.length === 0) throw AppError.validation("The file has no data rows. Fill in the template and upload it again.");
  return rows;
}
