import type { Metadata } from "next";
import Link from "next/link";
import { KeyRound, ScrollText, UserPlus, Users } from "lucide-react";
import { AuditList } from "@/components/admin/audit-list";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireRoleDashboard } from "@/modules/access";
import { getAdminOverview } from "@/modules/admin";

export const metadata: Metadata = { title: "Overview · Student 360" };

function Stat({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="space-y-0.5 px-4 py-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-xl font-semibold tabular-nums">{value}</dd>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export default async function AdminDashboardPage() {
  const actor = await requireRoleDashboard("ADMINISTRATOR");
  const o = await getAdminOverview(actor);

  return (
    <>
      <PageHeader
        title="Administration overview"
        description="Users, modules and recent administrative activity."
        breadcrumbs={[{ label: "Administration" }, { label: "Overview" }]}
        actions={
          o.can.addUser && (
            <Button asChild>
              <Link href="/admin/users?new=1">
                <UserPlus /> Add user
              </Link>
            </Button>
          )
        }
      />

      <Card>
        <CardContent className="p-0">
          <dl className="grid grid-cols-2 divide-x divide-y sm:grid-cols-3 lg:grid-cols-6 lg:divide-y-0">
            {o.users && (
              <>
                <Stat label="Total users" value={o.users.total} />
                <Stat label="Active users" value={o.users.active} />
                <Stat label="Pending invitations" value={o.users.pending} />
                <Stat label="Suspended / deactivated" value={o.users.disabled} />
              </>
            )}
            {o.modules && (
              <>
                <Stat label="Configured modules" value={o.modules.total} />
                <Stat label="Enabled modules" value={o.modules.enabled} />
              </>
            )}
          </dl>
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-2">
        {o.can.manageUsers && (
          <Button asChild variant="outline">
            <Link href="/admin/users">
              <Users /> Manage users
            </Link>
          </Button>
        )}
        {o.can.manageModules && (
          <Button asChild variant="outline">
            <Link href="/admin/modules">
              <KeyRound /> Manage roles and permissions
            </Link>
          </Button>
        )}
        {o.can.auditLogs && (
          <Button asChild variant="outline">
            <Link href="/admin/audit-logs">
              <ScrollText /> View audit logs
            </Link>
          </Button>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {o.activity && (
          <Card>
            <CardHeader className="border-b">
              <CardTitle>Recent user activity</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <AuditList entries={o.activity} empty="No sign-ins recorded yet." />
            </CardContent>
          </Card>
        )}
        {o.changes && (
          <Card>
            <CardHeader className="border-b">
              <CardTitle>Recent administrative changes</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <AuditList entries={o.changes} empty="No administrative changes yet." />
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}
