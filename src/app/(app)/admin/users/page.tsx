import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/shared/empty-state";
import { EntityReferences } from "@/components/shared/entity-references";
import { HistoryPanel } from "@/components/shared/history-panel";
import { UrlFilters } from "@/components/shared/url-filters";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ROLES, ROLE_META } from "@/modules/access";
import { getUserReferences } from "@/modules/references";
import { Users } from "lucide-react";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { StudentDirectory } from "@/components/students/student-directory";
import { UsersTable } from "@/components/admin/users/users-table";
import { canAccessModule, requireModulePage } from "@/modules/access";
import { countStudents } from "@/modules/students";
import { countUsers, listDepartments, listUserHistory, listUsers } from "@/modules/users";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Users · Student 360" };

type SearchParams = Record<string, string | string[] | undefined>;

export default async function UsersPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const actor = await requireModulePage("user-management", "VIEW");
  const params = await searchParams;
  const studentsAllowed = await canAccessModule(actor, "students", "VIEW");
  const TAB_IDS = ["overview", "students", "users", "assignments", "references", "history"] as const;
  type TabId = (typeof TAB_IDS)[number];
  const requested = TAB_IDS.find((t) => t === params.tab) ?? "overview";
  const tab: TabId = requested === "students" && !studentsAllowed ? "users" : requested;
  const counts = await countUsers(actor);
  const studentCount = studentsAllowed ? await countStudents(actor) : 0;

  const tabs: { id: TabId; label: string; count?: number }[] = [
    { id: "overview", label: "Overview" },
    ...(studentsAllowed ? [{ id: "students" as const, label: "Students", count: studentCount }] : []),
    { id: "users", label: "All Users", count: counts.users },
    { id: "assignments", label: "Assignments" },
    { id: "references", label: "References" },
    { id: "history", label: "History" },
  ];

  return (
    <>
      <PageHeader
        title="User Management"
        description="Manage student records and every sign-in account from one place."
        breadcrumbs={[{ label: "Administration" }, { label: "User Management" }]}
        actions={<HelpHint to="users" />}
      />
      <nav aria-label="User management sections" className="flex gap-1 border-b">
        {tabs.map((t) => (
          <Link
            key={t.id}
            href={`/admin/users?tab=${t.id}`}
            aria-current={tab === t.id ? "page" : undefined}
            className={cn(
              "-mb-px flex items-center gap-2 border-b-2 px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring",
              tab === t.id ? "border-informational text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
            {t.count !== undefined && (
              <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs tabular-nums text-muted-foreground" title="Total, ignoring filters">
                {t.count.toLocaleString()}
              </span>
            )}
          </Link>
        ))}
      </nav>
      {tab === "overview" && <Overview actor={actor} counts={counts} studentCount={studentCount} />}
      {tab === "students" && <StudentDirectory actor={actor} searchParams={params} />}
      {tab === "users" && <AllUsers actor={actor} openNew={params.new === "1"} />}
      {tab === "assignments" && <Assignments actor={actor} params={params} />}
      {tab === "references" && <UserReferences actor={actor} params={params} />}
      {tab === "history" && <HistoryPanel entries={await listUserHistory(actor)} />}
    </>
  );
}

async function AllUsers({ actor, openNew }: { actor: Awaited<ReturnType<typeof requireModulePage>>; openNew: boolean }) {
  const [users, departments, create, edit, exportAllowed] = await Promise.all([
    listUsers(actor),
    listDepartments(actor),
    canAccessModule(actor, "user-management", "CREATE"),
    canAccessModule(actor, "user-management", "EDIT"),
    canAccessModule(actor, "user-management", "EXPORT"),
  ]);
  return (
    <UsersTable
      users={users}
      departments={departments}
      currentUserId={actor.userId}
      openNew={openNew}
      can={{ create, edit, export: exportAllowed, assignAdministrator: actor.roles.includes("ADMINISTRATOR") }}
    />
  );
}

type Actor = Awaited<ReturnType<typeof requireModulePage>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function Overview({ actor, counts, studentCount }: { actor: Actor; counts: { users: number; students: number }; studentCount: number }) {
  const users = await listUsers(actor);
  const byRole = ROLES.map((r) => ({ role: r, n: users.filter((u) => u.roles.includes(r)).length })).filter((r) => r.n > 0);
  const inactive = users.filter((u) => u.status !== "ACTIVE").length;
  const items = [
    { label: "Accounts", value: counts.users, href: "/admin/users?tab=users" },
    { label: "Student records", value: studentCount || counts.students, href: "/admin/users?tab=students" },
    { label: "Not active", value: inactive, href: "/admin/users?tab=users" },
  ];
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-lg border bg-border">
        {items.map((i) => (
          <Link key={i.label} href={i.href} className="bg-card px-4 py-3 outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring">
            <dt className="text-xs text-muted-foreground">{i.label}</dt>
            <dd className="text-lg font-semibold tabular-nums">{i.value.toLocaleString()}</dd>
          </Link>
        ))}
      </dl>
      <section className="rounded-lg border bg-card p-4" aria-label="Accounts by role">
        <h2 className="mb-2 text-sm font-semibold">Accounts by role</h2>
        <ul className="grid gap-1 text-sm sm:grid-cols-2">
          {byRole.map((r) => (
            <li key={r.role} className="flex justify-between">
              <Link href={`/admin/users?tab=assignments&role=${r.role}`} className="hover:underline">{ROLE_META[r.role].label}</Link>
              <span className="tabular-nums text-muted-foreground">{r.n}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

async function Assignments({ actor, params }: { actor: Actor; params: SearchParams }) {
  const role = ROLES.find((r) => r === one(params.role));
  const q = one(params.q)?.trim().toLowerCase();
  const users = (await listUsers(actor))
    .filter((u) => (!role || u.roles.includes(role)) && (!q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)))
    .slice(0, 200);
  return (
    <div className="space-y-3">
      <UrlFilters searchLabel="Search name or email" filters={[{ key: "role", label: "Role", all: "All roles", options: ROLES.map((r) => ({ value: r, label: ROLE_META[r].label })) }]} />
      {users.length === 0 ? <EmptyState icon={Users} title="No users match" description="Try another role or search." /> : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader><TableRow><TableHead>User</TableHead><TableHead>Roles</TableHead><TableHead>Department</TableHead><TableHead>Batch / division</TableHead></TableRow></TableHeader>
            <TableBody>
              {users.map((u) => (
                <TableRow key={u.id}>
                  <TableCell className="max-w-56 truncate"><Link href={`/admin/users/${u.id}`} className="font-medium hover:underline">{u.name}</Link></TableCell>
                  <TableCell className="text-xs">{u.roles.map((r) => ROLE_META[r].label).join(", ") || "—"}</TableCell>
                  <TableCell>{u.department?.name ?? "—"}</TableCell>
                  <TableCell>{u.batch ? `${u.batch}${u.division ? ` · ${u.division}` : ""}` : "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <p className="text-xs text-muted-foreground">Open a user to change their roles and department.</p>
    </div>
  );
}

async function UserReferences({ actor, params }: { actor: Actor; params: SearchParams }) {
  const id = one(params.id);
  const q = one(params.q)?.trim().toLowerCase();
  const refs = id ? await getUserReferences(actor, id).catch(() => null) : null;
  const matches = q ? (await listUsers(actor)).filter((u) => u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)).slice(0, 8) : [];
  return (
    <div className="space-y-3">
      <UrlFilters searchLabel="Find a user by name or email" filters={[]} />
      {matches.length > 0 && (
        <ul className="divide-y rounded-lg border bg-card text-sm">
          {matches.map((u) => (
            <li key={u.id}><Link href={`/admin/users?tab=references&id=${u.id}`} className="flex justify-between px-3 py-2 hover:bg-muted/50"><span>{u.name}</span><span className="text-muted-foreground">{u.email}</span></Link></li>
          ))}
        </ul>
      )}
      {refs ? <EntityReferences title={refs.entity.label} groups={refs.groups} /> : <EmptyState icon={Users} title="Choose a user" description="Search for a user to see their roles, assignments and related records." />}
    </div>
  );
}
