import { Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ModuleRegistry } from "@/components/admin/modules/module-registry";
import { PermissionMatrixView } from "@/components/admin/modules/permission-matrix";
import { EmptyState } from "@/components/shared/empty-state";
import { EntityReferences } from "@/components/shared/entity-references";
import { HelpHint } from "@/components/shared/help-hint";
import { HistoryPanel } from "@/components/shared/history-panel";
import { PageHeader } from "@/components/shared/page-header";
import { SectionTabs } from "@/components/shared/section-tabs";
import { StatusBadge } from "@/components/shared/status-badge";
import { UrlFilters } from "@/components/shared/url-filters";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/utils";
import {
  ACTION_LABELS, ROLES, ROLE_META, canAccessModule, getPermissionMatrix, listAccessHistory, listRoleAssignments, listRoles, requireModulePage,
  type ModuleAction, type Role,
} from "@/modules/access";
import { getModuleReferences, getPermissionReferences, getRoleReferences } from "@/modules/references";

export const metadata: Metadata = { title: "Access Control · Student 360" };

const TABS = [
  ["overview", "Overview"],
  ["roles", "Roles"],
  ["permissions", "Permissions"],
  ["modules", "Modules"],
  ["assignments", "Role Assignments"],
  ["references", "References"],
  ["history", "History"],
] as const;
type Tab = (typeof TABS)[number][0];

const isRole = (v: string | undefined): v is Role => !!v && (ROLES as readonly string[]).includes(v);

export default async function AccessControlPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("module-management", "VIEW");
  const sp = await searchParams;
  const tab: Tab = TABS.find(([t]) => t === sp.tab)?.[0] ?? "overview";
  const [matrix, canManage] = await Promise.all([getPermissionMatrix(actor), canAccessModule(actor, "module-management", "MANAGE")]);
  const moduleKey = matrix.modules.find((m) => m.key === sp.module)?.key;
  const action = moduleKey ? matrix.modules.find((m) => m.key === moduleKey)?.actions.find((a) => a === sp.action) : undefined;
  const role = isRole(sp.role) ? sp.role : undefined;

  const body = await (async () => {
    switch (tab) {
      case "overview": {
        const roles = await listRoles(actor);
        const items = [
          { label: "Roles", value: roles.length, href: "/admin/access?tab=roles" },
          { label: "Enabled modules", value: matrix.modules.filter((m) => m.enabled).length, href: "/admin/access?tab=modules" },
          { label: "Permissions", value: matrix.modules.reduce((n, m) => n + m.actions.length, 0), href: "/admin/access?tab=permissions" },
          { label: "Role assignments", value: roles.reduce((n, r) => n + r.userCount, 0), href: "/admin/access?tab=assignments" },
        ];
        return (
          <div className="space-y-4">
            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border lg:grid-cols-4">
              {items.map((i) => (
                <Link key={i.label} href={i.href} className="bg-card px-4 py-3 outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring">
                  <dt className="text-xs text-muted-foreground">{i.label}</dt>
                  <dd className="text-lg font-semibold tabular-nums">{i.value}</dd>
                </Link>
              ))}
            </dl>
            <section className="rounded-lg border bg-card p-4 text-sm" aria-label="How access control works">
              <dl className="grid gap-3 sm:grid-cols-2">
                {[
                  ["Role", "A named responsibility, such as Faculty or Examination Staff. Roles are fixed; what they can do is configured."],
                  ["Permission", "One allowed action (view, create, edit, …) inside a module. Enforced by the server on every request."],
                  ["Module", "An application area, such as Attendance, in which permissions apply. Disabling a module closes it for every role."],
                  ["Role assignment", "The link between a user and a role. Changed from the user's profile in User Management."],
                ].map(([k, v]) => <div key={k}><dt className="font-medium">{k}</dt><dd className="text-muted-foreground">{v}</dd></div>)}
              </dl>
            </section>
          </div>
        );
      }
      case "roles": {
        const roles = await listRoles(actor);
        return (
          <div className="space-y-4">
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader><TableRow><TableHead>Role</TableHead><TableHead>Description</TableHead><TableHead>Default dashboard</TableHead><TableHead className="text-right">Users</TableHead><TableHead className="text-right">Modules</TableHead></TableRow></TableHeader>
                <TableBody>
                  {roles.map((r) => (
                    <TableRow key={r.role} data-state={r.role === role ? "selected" : undefined}>
                      <TableCell><Link href={`/admin/access?tab=roles&role=${r.role}`} className="font-medium text-informational hover:underline">{r.label}</Link></TableCell>
                      <TableCell className="max-w-md text-xs whitespace-normal text-muted-foreground">{r.description}</TableCell>
                      <TableCell className="font-mono text-xs">{r.home}</TableCell>
                      <TableCell className="text-right tabular-nums"><Link href={`/admin/access?tab=assignments&role=${r.role}`} className="hover:underline">{r.userCount}</Link></TableCell>
                      <TableCell className="text-right tabular-nums">{r.moduleCount}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            {role && <><h2 className="text-sm font-semibold">{ROLE_META[role].label}</h2><EntityReferences groups={(await getRoleReferences(actor, role)).groups} /></>}
            <p className="text-sm text-muted-foreground">Edit what a role can do on the Permissions tab. The Administrator role is fixed.</p>
          </div>
        );
      }
      case "permissions":
        return (
          <div className="space-y-4">
            <PermissionMatrixView matrix={matrix} canManage={canManage} />
            {moduleKey && action && <><h2 className="text-sm font-semibold">{matrix.modules.find((m) => m.key === moduleKey)?.name} · {ACTION_LABELS[action]}</h2><EntityReferences groups={(await getPermissionReferences(actor, moduleKey, action)).groups} /></>}
          </div>
        );
      case "modules":
        return (
          <div className="space-y-4">
            <ModuleRegistry modules={matrix.modules} canManage={canManage} />
            {moduleKey && <><h2 className="text-sm font-semibold">{matrix.modules.find((m) => m.key === moduleKey)?.name}</h2><EntityReferences groups={(await getModuleReferences(actor, moduleKey)).groups} /></>}
          </div>
        );
      case "assignments": {
        const rows = await listRoleAssignments(actor, { role, q: sp.q });
        return (
          <div className="space-y-3">
            <UrlFilters searchLabel="Search name or email" filters={[{ key: "role", label: "Role", all: "All roles", options: ROLES.map((r) => ({ value: r, label: ROLE_META[r].label })) }]} />
            {rows.length === 0 ? <EmptyState icon={Users} title="No assignments match" description="Try another role or search." /> : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader><TableRow><TableHead>User</TableHead><TableHead>Email</TableHead><TableHead>Role</TableHead><TableHead>Account</TableHead><TableHead>Assigned</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {rows.map((r) => (
                      <TableRow key={`${r.userId}-${r.role}`}>
                        <TableCell className="max-w-56 truncate"><Link href={`/admin/users/${r.userId}`} className="font-medium hover:underline">{r.name}</Link></TableCell>
                        <TableCell className="max-w-56 truncate">{r.email}</TableCell>
                        <TableCell>{ROLE_META[r.role].label}</TableCell>
                        <TableCell>{r.status === "ACTIVE" ? <StatusBadge status="success">Active</StatusBadge> : <StatusBadge status="neutral">{r.status.replace(/_/g, " ").toLowerCase()}</StatusBadge>}</TableCell>
                        <TableCell>{formatDate(r.assignedAt)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
            <p className="text-xs text-muted-foreground">Roles are assigned from a user&apos;s profile in User Management.</p>
          </div>
        );
      }
      case "references": {
        const type = sp.type === "module" || sp.type === "permission" ? sp.type : "role";
        const moduleOptions = matrix.modules.map((m) => ({ value: m.key, label: m.name }));
        const mod = matrix.modules.find((m) => m.key === moduleKey);
        const refs =
          type === "role" && role ? await getRoleReferences(actor, role)
          : type === "module" && moduleKey ? await getModuleReferences(actor, moduleKey)
          : type === "permission" && moduleKey && action ? await getPermissionReferences(actor, moduleKey, action as ModuleAction)
          : null;
        return (
          <div className="space-y-3">
            <UrlFilters searchLabel={null} filters={[
              { key: "type", label: "Entity type", all: "Roles", options: [{ value: "module", label: "Modules" }, { value: "permission", label: "Permissions" }] },
              ...(type === "role" ? [{ key: "role", label: "Role", all: "Choose a role", options: ROLES.map((r) => ({ value: r, label: ROLE_META[r].label })) }] : [{ key: "module", label: "Module", all: "Choose a module", options: moduleOptions }]),
              ...(type === "permission" && mod ? [{ key: "action", label: "Action", all: "Choose an action", options: mod.actions.map((a) => ({ value: a, label: ACTION_LABELS[a] })) }] : []),
            ]} />
            {refs ? <EntityReferences title={refs.entity.label} groups={refs.groups} /> : <EmptyState icon={Users} title="Choose an entity" description="Pick a role, module or permission to see what it is connected to." />}
          </div>
        );
      }
      case "history":
        return <HistoryPanel entries={await listAccessHistory(actor)} />;
    }
  })();

  return (
    <div className="space-y-4">
      <PageHeader
        title="Access Control"
        description="Roles, the permissions they hold, the modules those apply to, and who is assigned to each."
        breadcrumbs={[{ label: "Administration" }, { label: "Access Control" }]}
        actions={<HelpHint to="modulesPermissions" />}
      />
      <SectionTabs label="Access Control sections" tabs={TABS.map(([t, label]) => ({ href: `/admin/access?tab=${t}`, label, active: t === tab }))} />
      {body}
    </div>
  );
}
