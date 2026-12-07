import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { UsersTable } from "@/components/admin/users/users-table";
import { canAccessModule, requireModulePage } from "@/modules/access";
import { listDepartments, listUsers } from "@/modules/users";

export const metadata: Metadata = { title: "Users · Student 360" };

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const actor = await requireModulePage("user-management", "VIEW");
  const { new: openNew } = await searchParams;
  const [users, departments, create, edit, exportAllowed] = await Promise.all([
    listUsers(actor),
    listDepartments(actor),
    canAccessModule(actor, "user-management", "CREATE"),
    canAccessModule(actor, "user-management", "EDIT"),
    canAccessModule(actor, "user-management", "EXPORT"),
  ]);

  return (
    <>
      <PageHeader
        title="Users"
        description="Create accounts, assign roles and manage account access."
        breadcrumbs={[{ label: "Administration" }, { label: "Users" }]}
      />
      <UsersTable
        users={users}
        departments={departments}
        currentUserId={actor.userId}
        openNew={openNew === "1"}
        can={{
          create,
          edit,
          export: exportAllowed,
          assignAdministrator: actor.roles.includes("ADMINISTRATOR"),
        }}
      />
    </>
  );
}
