import type { Metadata } from "next";
import Link from "next/link";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listRoles, requireModulePage } from "@/modules/access";

export const metadata: Metadata = { title: "Roles · Student 360" };

export default async function RolesPage() {
  const actor = await requireModulePage("module-management", "VIEW");
  const roles = await listRoles(actor);
  return (
    <>
      <PageHeader
        title="Roles"
        description="Institutional roles, their default landing page and how many modules each can open."
        breadcrumbs={[{ label: "Administration" }, { label: "Roles" }]}
        actions={<HelpHint to="roles" />}
      />
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Role</TableHead>
              <TableHead>Description</TableHead>
              <TableHead>Default dashboard</TableHead>
              <TableHead className="text-right">Users</TableHead>
              <TableHead className="text-right">Modules</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {roles.map((r) => (
              <TableRow key={r.role}>
                <TableCell className="font-medium">{r.label}</TableCell>
                <TableCell className="max-w-md text-xs whitespace-normal text-muted-foreground">{r.description}</TableCell>
                <TableCell className="font-mono text-xs">{r.home}</TableCell>
                <TableCell className="text-right tabular-nums">{r.userCount}</TableCell>
                <TableCell className="text-right tabular-nums">{r.moduleCount}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <p className="text-sm text-muted-foreground">
        Edit what a role can do in the{" "}
        <Link href="/admin/modules" className="text-informational hover:underline">
          permission matrix
        </Link>
        . The Administrator role is fixed.
      </p>
    </>
  );
}
