import type { Metadata } from "next";
import Link from "next/link";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { StudentDirectory } from "@/components/students/student-directory";
import { UsersTable } from "@/components/admin/users/users-table";
import { canAccessModule, requireModulePage } from "@/modules/access";
import { countStudents } from "@/modules/students";
import { countUsers, listDepartments, listUsers } from "@/modules/users";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Users · Student 360" };

type SearchParams = Record<string, string | string[] | undefined>;

export default async function UsersPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const actor = await requireModulePage("user-management", "VIEW");
  const params = await searchParams;
  const studentsAllowed = await canAccessModule(actor, "students", "VIEW");
  const requested = params.tab === "users" ? "users" : params.tab === "students" ? "students" : null;
  const tab = requested === "students" && !studentsAllowed ? "users" : (requested ?? (studentsAllowed ? "students" : "users"));
  const counts = await countUsers(actor);
  const studentCount = studentsAllowed ? await countStudents(actor) : 0;

  const tabs = [
    ...(studentsAllowed ? [{ id: "students", label: "Students", count: studentCount }] : []),
    { id: "users", label: "All Users", count: counts.users },
  ];

  return (
    <>
      <PageHeader
        title="User Management"
        description="Manage student records and every sign-in account from one place."
        breadcrumbs={[{ label: "Administration" }, { label: "Users" }]}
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
            <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs tabular-nums text-muted-foreground" title="Total, ignoring filters">
              {t.count.toLocaleString()}
            </span>
          </Link>
        ))}
      </nav>
      {tab === "students" ? (
        <StudentDirectory actor={actor} searchParams={params} />
      ) : (
        <AllUsers actor={actor} openNew={params.new === "1"} />
      )}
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
