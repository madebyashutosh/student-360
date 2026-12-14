import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EntityReferences } from "@/components/shared/entity-references";
import { UserDetailView } from "@/components/admin/users/user-detail";
import { AppError } from "@/lib/errors/app-error";
import { canAccessModule, requireModulePage } from "@/modules/access";
import { getUserReferences } from "@/modules/references";
import { getUserDetail, listDepartments } from "@/modules/users";

export const metadata: Metadata = { title: "User · Student 360" };

export default async function UserDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const actor = await requireModulePage("user-management", "VIEW");
  const { id } = await params;
  const detail = await getUserDetail(actor, id).catch((err) => {
    if (err instanceof AppError && err.status === 404) return null;
    throw err;
  });
  if (!detail) notFound();

  const [departments, edit] = await Promise.all([
    listDepartments(actor),
    canAccessModule(actor, "user-management", "EDIT"),
  ]);
  const references = await getUserReferences(actor, id);
  return (
    <>
      <UserDetailView
        detail={detail}
        departments={departments}
        currentUserId={actor.userId}
        canEdit={edit}
        canViewAudit={await canAccessModule(actor, "audit-logs", "VIEW")}
        canAssignAdministrator={actor.roles.includes("ADMINISTRATOR")}
      />
      <EntityReferences id="references" groups={references.groups} />
    </>
  );
}
