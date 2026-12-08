import type { z } from "zod";
import type { ImportFieldError } from "./types";
import type { TemplateColumn } from "./workbook";

export const isBlank = (v: string | undefined) => !v || v.trim() === "";

/** Case-insensitive label/code lookup used to turn friendly spreadsheet values into ids and enums. */
export function lookup<T>(entries: [string, T][]) {
  const map = new Map(entries.map(([k, v]) => [k.trim().toLowerCase(), v]));
  return (input: string) => map.get(input.trim().toLowerCase());
}

/** Maps a Zod issue path (e.g. ["guardian", "phone"]) onto the template column it came from. */
export function issueField(path: PropertyKey[]): string {
  const [head, next] = path;
  if ((head === "guardian" || head === "emergency") && typeof next === "string") {
    return `${head}${next.charAt(0).toUpperCase()}${next.slice(1)}`;
  }
  return typeof head === "string" ? head : String(head);
}

export function zodErrors(issues: z.core.$ZodIssue[], columns: TemplateColumn[]): ImportFieldError[] {
  const header = new Map(columns.map((c) => [c.key, c.header]));
  const seen = new Set<string>();
  const out: ImportFieldError[] = [];
  for (const issue of issues) {
    const key = issueField(issue.path);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ field: header.get(key) ?? key, message: issue.message });
  }
  return out;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
export const isIsoDate = (v: string) => ISO_DATE.test(v) && !Number.isNaN(Date.parse(v));
