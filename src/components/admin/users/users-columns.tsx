"use client";

import { MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { createColumnHelper } from "@tanstack/react-table";
import { DataTableColumnHeader } from "@/components/data-table/column-header";
import type { DataTableFeatures } from "@/components/data-table/features";
import { StatusBadge } from "@/components/shared/status-badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatDate, formatDateTime } from "@/lib/utils";
import { ROLE_META } from "@/modules/access/shared";
import { STATUS_BADGE, STATUS_LABELS, type UserAction, type UserRow } from "@/modules/users/shared";
import { USER_ACTIONS, availableActions } from "./user-actions";
import { RoleBadges } from "./role-badge";

const helper = createColumnHelper<DataTableFeatures, UserRow>();

export const COLUMN_LABELS: Record<string, string> = {
  name: "User",
  email: "Email",
  institutionalId: "User ID",
  roles: "Role",
  department: "Department",
  batch: "Batch / Division",
  status: "Status",
  lastLoginAt: "Last login",
  createdAt: "Created",
};

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export function buildUserColumns({
  currentUserId,
  canEdit,
  onEdit,
  onAction,
}: {
  currentUserId: string;
  canEdit: boolean;
  onEdit: (user: UserRow) => void;
  onAction: (user: UserRow, action: UserAction) => void;
}) {
  return helper.columns([
    helper.display({
      id: "select",
      header: ({ table }) => (
        <Checkbox
          checked={table.getIsAllPageRowsSelected() || (table.getIsSomePageRowsSelected() && "indeterminate")}
          onCheckedChange={(v) => table.toggleAllPageRowsSelected(!!v)}
          aria-label="Select all rows on this page"
        />
      ),
      cell: ({ row }) => (
        <Checkbox
          checked={row.getIsSelected()}
          onCheckedChange={(v) => row.toggleSelected(!!v)}
          onClick={(e) => e.stopPropagation()}
          aria-label={`Select ${row.original.name}`}
        />
      ),
      enableSorting: false,
      enableHiding: false,
    }),
    helper.accessor("name", {
      id: "name",
      header: ({ column }) => <DataTableColumnHeader column={column} title="User" />,
      cell: ({ row }) => {
        const u = row.original;
        return (
          <div className="flex min-w-0 items-center gap-2.5">
            <Avatar className="size-7">
              {u.image && <AvatarImage src={u.image} alt="" />}
              <AvatarFallback className="text-[10px]">{initials(u.name)}</AvatarFallback>
            </Avatar>
            <Link
              href={`/admin/users/${u.id}`}
              className="max-w-48 truncate font-medium hover:underline focus-visible:underline"
            >
              {u.name}
            </Link>
          </div>
        );
      },
      enableHiding: false,
    }),
    helper.accessor("email", {
      id: "email",
      header: ({ column }) => <DataTableColumnHeader column={column} title="Email" />,
      cell: ({ getValue }) => <span className="block max-w-56 truncate text-muted-foreground">{getValue()}</span>,
    }),
    helper.accessor((u) => u.institutionalId ?? "", {
      id: "institutionalId",
      header: ({ column }) => <DataTableColumnHeader column={column} title="User ID" />,
      cell: ({ getValue }) => <span className="font-mono text-xs">{getValue() || "—"}</span>,
    }),
    helper.accessor((u) => u.roles.map((r) => ROLE_META[r].label).join(", "), {
      id: "roles",
      header: ({ column }) => <DataTableColumnHeader column={column} title="Role" />,
      cell: ({ row }) => <RoleBadges roles={row.original.roles} />,
      filterFn: (row, _id, value: string[]) => value.some((v) => row.original.roles.some((r) => r === v)),
    }),
    helper.accessor((u) => u.department?.id ?? "", {
      id: "department",
      header: ({ column }) => <DataTableColumnHeader column={column} title="Department" />,
      cell: ({ row }) => <span className="block max-w-40 truncate">{row.original.department?.name ?? "—"}</span>,
      sortFn: (a, b) =>
        (a.original.department?.name ?? "").localeCompare(b.original.department?.name ?? ""),
      filterFn: (row, _id, value: string[]) => value.includes(row.original.department?.id ?? ""),
    }),
    helper.accessor((u) => [u.batch, u.division].filter(Boolean).join(" / "), {
      id: "batch",
      header: ({ column }) => <DataTableColumnHeader column={column} title="Batch / Division" />,
      cell: ({ getValue }) => getValue() || "—",
    }),
    helper.accessor("status", {
      id: "status",
      header: ({ column }) => <DataTableColumnHeader column={column} title="Status" />,
      cell: ({ row }) => (
        <StatusBadge status={STATUS_BADGE[row.original.status]}>{STATUS_LABELS[row.original.status]}</StatusBadge>
      ),
      filterFn: (row, _id, value: string[]) => value.includes(row.original.status),
    }),
    helper.accessor((u) => (u.lastLoginAt ? new Date(u.lastLoginAt).getTime() : 0), {
      id: "lastLoginAt",
      header: ({ column }) => <DataTableColumnHeader column={column} title="Last login" />,
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-muted-foreground">
          {row.original.lastLoginAt ? formatDateTime(row.original.lastLoginAt) : "Never"}
        </span>
      ),
    }),
    helper.accessor((u) => new Date(u.createdAt).getTime(), {
      id: "createdAt",
      header: ({ column }) => <DataTableColumnHeader column={column} title="Created" />,
      cell: ({ row }) => <span className="whitespace-nowrap text-muted-foreground">{formatDate(row.original.createdAt)}</span>,
      filterFn: (row, _id, value: { from?: number; to?: number }) => {
        const t = new Date(row.original.createdAt).getTime();
        return (value.from === undefined || t >= value.from) && (value.to === undefined || t <= value.to);
      },
    }),
    helper.display({
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      cell: ({ row }) => {
        const u = row.original;
        const isSelf = u.id === currentUserId;
        const actions = canEdit ? availableActions(u).filter((a) => !(isSelf && ["suspend", "deactivate", "revoke_sessions"].includes(a))) : [];
        return (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="size-8" aria-label={`Actions for ${u.name}`} onClick={(e) => e.stopPropagation()}>
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>Actions</DropdownMenuLabel>
              <DropdownMenuItem asChild>
                <Link href={`/admin/users/${u.id}`}>View details</Link>
              </DropdownMenuItem>
              {canEdit && <DropdownMenuItem onSelect={() => onEdit(u)}>Edit user</DropdownMenuItem>}
              {actions.length > 0 && <DropdownMenuSeparator />}
              {actions.map((a) => (
                <DropdownMenuItem
                  key={a}
                  variant={USER_ACTIONS[a].destructive ? "destructive" : "default"}
                  onSelect={() => onAction(u, a)}
                >
                  {USER_ACTIONS[a].label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        );
      },
      enableSorting: false,
      enableHiding: false,
    }),
  ]);
}
