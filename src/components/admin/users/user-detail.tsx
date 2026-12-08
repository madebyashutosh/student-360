"use client";

import { ChevronDown, Pencil } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ProfilePhotoUploader } from "@/components/profile/photo-uploader";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDate, formatDateTime } from "@/lib/utils";
import { LEVEL_LABELS } from "@/modules/access/shared";
import { AUDIT_ACTION_LABELS, type AuditAction } from "@/modules/audit/shared";
import { STATUS_BADGE, STATUS_LABELS, type DepartmentOption } from "@/modules/users/shared";
import type { UserDetail } from "@/modules/users";
import { RoleBadges } from "./role-badge";
import { USER_ACTIONS, availableActions, useUserAction } from "./user-actions";
import { UserFormSheet } from "./user-form-sheet";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children || "—"}</dd>
    </div>
  );
}

export function UserDetailView({
  detail,
  departments,
  currentUserId,
  canEdit,
  canViewAudit,
  canAssignAdministrator,
}: {
  detail: UserDetail;
  departments: DepartmentOption[];
  currentUserId: string;
  canEdit: boolean;
  canViewAudit: boolean;
  canAssignAdministrator: boolean;
}) {
  const { user, sessions, modules, activity } = detail;
  const [editOpen, setEditOpen] = useState(false);
  const { request, dialog } = useUserAction();
  const isSelf = user.id === currentUserId;
  const actions = canEdit
    ? availableActions(user).filter((a) => !(isSelf && ["suspend", "deactivate", "revoke_sessions"].includes(a)))
    : [];

  return (
    <>
      <PageHeader
        title={user.name}
        description={user.email}
        breadcrumbs={[
          { label: "Administration" },
          { label: "Users", href: "/admin/users" },
          { label: user.name },
        ]}
        actions={
          canEdit && (
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setEditOpen(true)}>
                <Pencil /> Edit
              </Button>
              {actions.length > 0 && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button>
                      Actions <ChevronDown />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {actions.map((a) => (
                      <DropdownMenuItem
                        key={a}
                        variant={USER_ACTIONS[a].destructive ? "destructive" : "default"}
                        onSelect={() => request(user, a)}
                      >
                        {USER_ACTIONS[a].label}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          )
        }
      />

      <div className="flex items-center gap-3">
        <UserAvatar name={user.name} image={user.image} className="size-10" />
        <StatusBadge status={STATUS_BADGE[user.status]}>{STATUS_LABELS[user.status]}</StatusBadge>
        <RoleBadges roles={user.roles} />
      </div>

      <Tabs defaultValue="profile">
        <TabsList>
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="access">Access</TabsTrigger>
          <TabsTrigger value="activity">Activity & sessions</TabsTrigger>
        </TabsList>

        <TabsContent value="profile" className="space-y-4 pt-4">
          {user.isStudentRecord && (
            <p className="text-sm text-muted-foreground">
              This is a student account.{" "}
              <Link href={`/students/${user.id}`} className="text-informational hover:underline">
                Open the student profile
              </Link>{" "}
              for admission and academic details.
            </p>
          )}
          <Card>
            <CardContent>
              <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="Full name">{user.name}</Field>
                <Field label="Institutional email">{user.email}</Field>
                <Field label="User ID">
                  {user.institutionalId && <span className="font-mono">{user.institutionalId}</span>}
                </Field>
                <Field label="Department / School">{user.department?.name}</Field>
                <Field label="Batch">{user.batch}</Field>
                <Field label="Division">{user.division}</Field>
                <Field label="Phone">{user.phone}</Field>
                <Field label="Last login">{user.lastLoginAt ? formatDateTime(user.lastLoginAt) : "Never"}</Field>
                <Field label="Created">{formatDate(user.createdAt)}</Field>
                <Field label="Invited">{detail.invitedAt ? formatDateTime(detail.invitedAt) : ""}</Field>
                <Field label="Activated">{detail.activatedAt ? formatDateTime(detail.activatedAt) : ""}</Field>
              </dl>
            </CardContent>
          </Card>
          {(canEdit || isSelf) && !user.isStudentRecord && (
            <Card>
              <CardHeader>
                <CardTitle>Profile photo</CardTitle>
              </CardHeader>
              <CardContent>
                <ProfilePhotoUploader userId={user.id} name={user.name} image={user.image} />
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="access" className="space-y-3 pt-4">
          <p className="text-sm text-muted-foreground">
            Modules reachable through the assigned roles. Module access never overrides record-level scope
            (own record, assigned students, department).{" "}
            <Link href="/admin/modules" className="text-informational hover:underline">
              Manage permissions
            </Link>
          </p>
          <div className="overflow-hidden rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Module</TableHead>
                  <TableHead>Access</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {modules.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={3} className="h-20 text-center text-muted-foreground">
                      No modules are available to this user&apos;s roles.
                    </TableCell>
                  </TableRow>
                ) : (
                  modules.map((m) => (
                    <TableRow key={m.moduleKey}>
                      <TableCell className="font-medium">{m.name}</TableCell>
                      <TableCell>{LEVEL_LABELS[m.level]}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {m.actions.map((a) => a.toLowerCase()).join(", ")}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="activity" className="grid gap-6 pt-4 lg:grid-cols-2">
          <Card>
            <CardHeader className="border-b">
              <CardTitle>Active sessions ({sessions.length})</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {sessions.length === 0 ? (
                <p className="px-4 py-6 text-sm text-muted-foreground">No active sessions.</p>
              ) : (
                <ul className="divide-y">
                  {sessions.map((s) => (
                    <li key={s.id} className="px-4 py-2.5 text-sm">
                      <p className="truncate">{s.userAgent ?? "Unknown device"}</p>
                      <p className="text-xs text-muted-foreground">
                        Started {formatDateTime(s.createdAt)} · expires {formatDateTime(s.expiresAt)}
                        {s.ipAddress ? ` · ${s.ipAddress}` : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="border-b">
              <CardTitle>Recent access and activity</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {!canViewAudit ? (
                <p className="px-4 py-6 text-sm text-muted-foreground">Activity history requires audit log access.</p>
              ) : activity.length === 0 ? (
                <p className="px-4 py-6 text-sm text-muted-foreground">No recorded activity.</p>
              ) : (
                <ul className="divide-y">
                  {activity.map((e) => (
                    <li key={e.id} className="px-4 py-2.5 text-sm">
                      <div className="flex justify-between gap-3">
                        <span className="font-medium">{AUDIT_ACTION_LABELS[e.action as AuditAction] ?? e.action}</span>
                        <time className="shrink-0 text-xs text-muted-foreground">{formatDateTime(e.createdAt)}</time>
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        {e.summary}
                        {e.actorLabel ? ` · by ${e.actorLabel}` : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {canEdit && (
        <UserFormSheet
          key={String(editOpen)}
          open={editOpen}
          onOpenChange={setEditOpen}
          departments={departments}
          user={user}
          canAssignAdministrator={canAssignAdministrator}
        />
      )}
      {dialog}
    </>
  );
}
