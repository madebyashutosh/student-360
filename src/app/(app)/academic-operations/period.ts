import { defaultPeriod, filterSchema, type FilterOptions, type FilterValues } from "@/modules/academic-operations";
import type { OpsFilterKey } from "@/components/academic-operations/ops-filters";

/**
 * The filter a report runs with. Unless the user chose an academic year or semester (including "all"), reports open on the
 * semester running now, so the dashboard answers for one semester rather than mixing years.
 */
export function resolveReportFilter(raw: Record<string, string | undefined>, options: FilterOptions): { filter: FilterValues; defaults: Partial<Record<OpsFilterKey, string>> } {
  const filter = filterSchema.parse(raw);
  const chosen = raw.academicYear !== undefined || raw.semester !== undefined;
  const period = chosen ? null : defaultPeriod(options.calendars);
  if (!period) return { filter, defaults: {} };
  return { filter: { ...filter, academicYear: period.academicYear, semester: period.semester }, defaults: { academicYear: period.academicYear, semester: String(period.semester) } };
}
