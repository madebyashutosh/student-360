import { StatusBadge } from "@/components/shared/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ROLE_META } from "@/modules/access/shared";
import type { ComparisonModule } from "@/modules/help";
import type { Role } from "@/modules/access/shared";
import { cn } from "@/lib/utils";
import { ActionChips, ChipLegend, cellState } from "./permission-ui";

/** Role × module matrix straight from stored permission records, with disabled and scoped states made explicit. */
export function PermissionComparison({ roles, modules }: { roles: Role[]; modules: ComparisonModule[] }) {
  return (
    <div className="space-y-3">
      <ChipLegend />
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="sticky left-0 z-10 min-w-56 bg-card">Module</TableHead>
              {roles.map((r) => (
                <TableHead key={r} className="min-w-44">
                  {ROLE_META[r].label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {modules.map((m) => (
              <TableRow key={m.key} className={cn(!m.enabled && "bg-muted/30")}>
                <TableCell className="sticky left-0 z-10 bg-card align-top">
                  <p className={cn("text-sm font-medium", !m.enabled && "text-muted-foreground")}>{m.name}</p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {!m.enabled && <StatusBadge status="neutral">Module disabled</StatusBadge>}
                    {!m.implemented && <StatusBadge status="info">Not yet available</StatusBadge>}
                  </div>
                </TableCell>
                {roles.map((r) => {
                  const cell = m.byRole[r];
                  return (
                    <TableCell key={r} className="align-top">
                      <ActionChips state={(a) => cellState(m, cell.granted, a)} />
                      {m.enabled && cell.granted.length > 0 && cell.scope && (
                        <p className="mt-1 text-xs text-muted-foreground">Scope: {cell.scope}</p>
                      )}
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <p className="text-xs text-muted-foreground">
        Administrator permissions are fixed. A disabled module is unreachable for every role regardless of stored
        permissions. Scope applies on top of module permissions and is enforced separately on student records.
      </p>
    </div>
  );
}
