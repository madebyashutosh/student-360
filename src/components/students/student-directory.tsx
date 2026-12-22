import Link from "next/link";
import { StudentsTable } from "@/components/students/students-table";
import type { Actor } from "@/lib/permissions/types";
import { canAccessModule } from "@/modules/access";
import {
  getStudentFilterOptions,
  getStudentSummary,
  listStudents,
  studentListQuerySchema,
} from "@/modules/students";

const SUMMARY_ITEMS = [
  { key: "total", label: "Total students", hint: "All student records" },
  { key: "active", label: "Active", hint: "Currently enrolled" },
  { key: "graduated", label: "Graduated", hint: "Completed the programme" },
  { key: "inactive", label: "Inactive / discontinued", hint: "On leave or discontinued" },
  { key: "incomplete", label: "Incomplete profiles", hint: "Missing contacts or admission details" },
] as const;

/** Server component shared by /students and the Students tab of /admin/users. All data is queried per request, page by page. */
export async function StudentDirectory({
  actor,
  searchParams,
}: {
  actor: Actor;
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const flat = Object.fromEntries(
    Object.entries(searchParams).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
  );
  const query = studentListQuerySchema.parse(flat);
  const [result, summary, options, create, edit, account] = await Promise.all([
    listStudents(actor, query),
    getStudentSummary(actor),
    getStudentFilterOptions(actor),
    canAccessModule(actor, "students", "CREATE"),
    canAccessModule(actor, "students", "EDIT"),
    canAccessModule(actor, "user-management", "EDIT"),
  ]);

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 divide-x divide-y rounded-lg border bg-card sm:grid-cols-3 lg:grid-cols-5 lg:divide-y-0">
        {SUMMARY_ITEMS.map((item) => (
          <div key={item.key} className="px-4 py-3">
            <dt className="text-xs text-muted-foreground">{item.label}</dt>
            <dd className="text-2xl font-semibold tabular-nums">
              {item.key === "incomplete" ? (
                <Link href="/students?incomplete=1" className="rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
                  {summary[item.key].toLocaleString()}
                </Link>
              ) : (
                summary[item.key].toLocaleString()
              )}
            </dd>
            <p className="truncate text-xs text-muted-foreground">{item.hint}</p>
          </div>
        ))}
      </dl>
      <StudentsTable result={result} options={options} sort={{ key: query.sort, dir: query.dir }} can={{ create, edit, account }} />
    </div>
  );
}
