import Link from "next/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { HierarchyData, HierarchyNode } from "@/modules/institution";

const LIMIT = 12;

interface Unit { node: HierarchyNode; type: string; parent: string; children: number }

function units(data: HierarchyData): Unit[] {
  const dept = (d: HierarchyNode, parent: string): Unit => ({ node: d, type: "Department", parent, children: d.children.length });
  return [
    ...data.schools.map((s): Unit => ({ node: s, type: "School", parent: "Institution", children: s.children.length })),
    ...data.schools.flatMap((s) => s.children.map((d) => dept(d, s.name))),
    ...data.unassigned.map((d) => dept(d, "No school")),
  ];
}

/** A short preview of the top-level units (schools and departments); the full hierarchy lives in Relationships. */
export function UnitsPreview({ data }: { data: HierarchyData }) {
  const all = units(data);
  const shown = all.slice(0, LIMIT);
  return (
    <section aria-labelledby="units-title" className="rounded-lg border bg-card">
      <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <h2 id="units-title" className="text-sm font-semibold">Organizational units</h2>
        <Link href="/admin/structure?tab=relationships" className="text-xs text-informational outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">Open Relationships</Link>
      </div>
      {shown.length === 0 ? (
        <p className="px-4 py-4 text-sm text-muted-foreground">No schools or departments yet. Add a school to start building the structure.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Unit</TableHead>
              <TableHead>Type</TableHead>
              <TableHead className="hidden sm:table-cell">Parent</TableHead>
              <TableHead className="hidden text-right md:table-cell">Children</TableHead>
              <TableHead className="text-right">Students</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map(({ node, type, parent, children }) => (
              <TableRow key={node.id}>
                <TableCell className="max-w-52">
                  <span className="flex items-baseline gap-2">
                    <span className={node.isActive ? "truncate font-medium" : "truncate font-medium text-muted-foreground"} title={node.label}>{node.label}</span>
                    {node.code && <span className="shrink-0 font-mono text-xs text-muted-foreground">{node.code}</span>}
                    {!node.isActive && <span className="shrink-0 text-xs text-muted-foreground">Inactive</span>}
                  </span>
                </TableCell>
                <TableCell className="text-muted-foreground">{type}</TableCell>
                <TableCell className="hidden max-w-48 truncate text-muted-foreground sm:table-cell">{parent}</TableCell>
                <TableCell className="hidden text-right tabular-nums text-muted-foreground md:table-cell">{children.toLocaleString()}</TableCell>
                <TableCell className="text-right tabular-nums">{(node.students ?? 0).toLocaleString()}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {all.length > shown.length && <p className="border-t px-4 py-2 text-xs text-muted-foreground">Showing {shown.length} of {all.length} schools and departments. Programs and sections are in Relationships.</p>}
    </section>
  );
}
