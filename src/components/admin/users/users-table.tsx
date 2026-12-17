"use client";

import { useTable } from "@tanstack/react-table";
import { Download, Search, UserPlus, Users, X } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { BulkImportDialog } from "@/components/shared/bulk-import-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableFacetedFilter } from "@/components/data-table/faceted-filter";
import { dataTableFeatures } from "@/components/data-table/features";
import { DataTablePagination } from "@/components/data-table/pagination";
import { DataTableViewOptions } from "@/components/data-table/view-options";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DatePicker } from "@/components/shared/date-picker";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SearchInput } from "@/components/shared/search-input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiRequest } from "@/lib/api/client";
import { formatDate } from "@/lib/utils";
import { ROLES, ROLE_META, type Role } from "@/modules/access/shared";
import {
  ACCOUNT_STATUSES,
  STATUS_LABELS,
  type BulkAction,
  type BulkResult,
  type DepartmentOption,
  isIncompleteProfile,
  type UserRow,
} from "@/modules/users/shared";
import { COLUMN_LABELS, buildUserColumns } from "./users-columns";
import { useUserAction } from "./user-actions";
import { UserFormSheet } from "./user-form-sheet";

interface Props {
  users: UserRow[];
  departments: DepartmentOption[];
  currentUserId: string;
  can: { create: boolean; edit: boolean; export: boolean; assignAdministrator: boolean };
  openNew?: boolean;
  /** Filters applied on first render, e.g. when arriving from the overview. */
  initialFilters?: { roles?: string[]; status?: string[]; incompleteProfile?: boolean };
}

type CreatedRange = { from?: number; to?: number };

const BULK_COPY: Record<BulkAction, { title: string; confirmLabel: string; destructive?: boolean; description: string }> = {
  activate: { title: "Activate selected users?", confirmLabel: "Activate", description: "Selected accounts will be able to sign in. Accounts never activated receive an invitation." },
  deactivate: { title: "Deactivate selected users?", confirmLabel: "Deactivate", destructive: true, description: "Selected accounts are signed out everywhere and blocked from signing in." },
  assign_role: { title: "Assign role to selected users?", confirmLabel: "Assign role", description: "The role is added to each selected user. Existing roles are kept." },
  resend_invitation: { title: "Resend invitations?", confirmLabel: "Resend", description: "A new invitation link is sent to each selected user who has not yet activated their account." },
};

export function UsersTable({ users, departments, currentUserId, can, openNew, initialFilters }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [incomplete, setIncomplete] = useState(!!initialFilters?.incompleteProfile);
  const [formOpen, setFormOpen] = useState(!!openNew && can.create);
  const [editing, setEditing] = useState<UserRow | undefined>();
  const [formKey, setFormKey] = useState(0);
  const [bulk, setBulk] = useState<BulkAction | null>(null);
  const [bulkRole, setBulkRole] = useState<Role>("FACULTY");
  const [bulkPending, setBulkPending] = useState(false);
  const { request, dialog } = useUserAction();

  const columns = useMemo(
    () =>
      buildUserColumns({
        currentUserId,
        canEdit: can.edit,
        onEdit: (u) => {
          setEditing(u);
          setFormKey((k) => k + 1);
          setFormOpen(true);
        },
        onAction: request,
      }),
    // `request` identity changes with local state only; handlers read fresh state when invoked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentUserId, can.edit],
  );

  const data = useMemo(() => (incomplete ? users.filter(isIncompleteProfile) : users), [users, incomplete]);

  const table = useTable({
    features: dataTableFeatures,
    columns,
    data,
    getRowId: (row) => row.id,
    initialState: {
      pagination: { pageIndex: 0, pageSize: 20 },
      columnFilters: [
        ...(initialFilters?.roles?.length ? [{ id: "roles", value: initialFilters.roles }] : []),
        ...(initialFilters?.status?.length ? [{ id: "status", value: initialFilters.status }] : []),
      ],
    },
    getColumnCanGlobalFilter: (column) => ["name", "email", "institutionalId"].includes(column.id),
    globalFilterFn: "includesString",
    autoResetPageIndex: true,
    columnResizeMode: "onChange",
  });

  const state = table.store.state;
  const filterValue = <T,>(id: string): T | undefined => state.columnFilters.find((f) => f.id === id)?.value as T | undefined;
  const setFilter = (id: string, value: unknown) => table.getColumn(id)?.setFilterValue(value);

  const roleFilter = filterValue<string[]>("roles") ?? [];
  const deptFilter = filterValue<string[]>("department") ?? [];
  const statusFilter = filterValue<string[]>("status") ?? [];
  const created = filterValue<CreatedRange>("createdAt") ?? {};
  const search = typeof state.globalFilter === "string" ? state.globalFilter : "";

  const hasFilters =
    search !== "" ||
    incomplete ||
    roleFilter.length + deptFilter.length + statusFilter.length > 0 ||
    created.from !== undefined ||
    created.to !== undefined;

  function setCreated(next: CreatedRange) {
    setFilter("createdAt", next.from === undefined && next.to === undefined ? undefined : next);
  }

  // The URL mirrors this filter so the view survives a refresh and can be shared.
  function changeIncomplete(on: boolean) {
    setIncomplete(on);
    const next = new URLSearchParams(searchParams.toString());
    if (on) next.set("incomplete", "1");
    else next.delete("incomplete");
    router.replace(`/admin/users?${next.toString()}`, { scroll: false });
  }

  function clearAll() {
    if (incomplete) changeIncomplete(false);
    table.setGlobalFilter("");
    table.setColumnFilters([]);
  }

  const selectedRows = table.getSelectedRowModel().rows.map((r) => r.original);
  const filteredCount = table.getFilteredRowModel().rows.length;

  async function runBulk() {
    if (!bulk) return;
    setBulkPending(true);
    try {
      const result = await apiRequest<BulkResult>("/api/v1/admin/users/bulk", "POST", {
        ids: selectedRows.map((u) => u.id),
        action: bulk,
        ...(bulk === "assign_role" ? { role: bulkRole } : {}),
      });
      if (result.failed.length === 0) toast.success(`${result.succeeded} user(s) updated`);
      else
        toast.warning(`${result.succeeded} updated, ${result.failed.length} skipped`, {
          description: result.failed
            .slice(0, 3)
            .map((f) => `${f.label}: ${f.reason}`)
            .join("; "),
        });
      setBulk(null);
      table.resetRowSelection();
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Bulk action failed");
    } finally {
      setBulkPending(false);
    }
  }

  async function exportCsv(ids: string[]) {
    try {
      const response = await fetch("/api/v1/admin/users/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      if (!response.ok) throw new Error("Export failed");
      const url = URL.createObjectURL(await response.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = "users.csv";
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${ids.length} user(s)`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Export failed");
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          value={search}
          onValueChange={(v) => table.setGlobalFilter(v)}
          placeholder="Search name, email or user ID"
          aria-label="Search users"
          className="w-full sm:w-72"
          inputClassName="h-8"
        />
        <DataTableFacetedFilter
          title="Role"
          selected={roleFilter}
          onChange={(v) => setFilter("roles", v.length ? v : undefined)}
          options={ROLES.map((r) => ({ value: r, label: ROLE_META[r].label }))}
        />
        <DataTableFacetedFilter
          title="Department"
          selected={deptFilter}
          onChange={(v) => setFilter("department", v.length ? v : undefined)}
          options={departments.map((d) => ({ value: d.id, label: d.name }))}
        />
        <DataTableFacetedFilter
          title="Status"
          selected={statusFilter}
          onChange={(v) => setFilter("status", v.length ? v : undefined)}
          options={ACCOUNT_STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] }))}
        />
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm" className="h-8 border-dashed">
              Created
              {(created.from !== undefined || created.to !== undefined) && (
                <Badge variant="secondary" className="px-1.5 font-normal">
                  {created.from !== undefined ? formatDate(new Date(created.from)) : "…"} –{" "}
                  {created.to !== undefined ? formatDate(new Date(created.to)) : "…"}
                </Badge>
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-64 space-y-3">
            <div className="space-y-1.5">
              <Label>From</Label>
              <DatePicker
                value={created.from !== undefined ? new Date(created.from) : undefined}
                onChange={(d) => setCreated({ ...created, from: d ? startOfDay(d) : undefined })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>To</Label>
              <DatePicker
                value={created.to !== undefined ? new Date(created.to) : undefined}
                onChange={(d) => setCreated({ ...created, to: d ? endOfDay(d) : undefined })}
              />
            </div>
          </PopoverContent>
        </Popover>
        {incomplete && (
          <Badge variant="secondary" className="h-8 gap-1.5 pl-2.5 pr-1 font-normal" title="No role, or no department (administrators are exempt)">
            Incomplete profile
            <button
              type="button"
              aria-label="Remove incomplete profile filter"
              onClick={() => changeIncomplete(false)}
              className="rounded-md p-1 outline-none hover:bg-background focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="size-3" />
            </button>
          </Badge>
        )}
        {hasFilters && (
          <Button variant="ghost" size="sm" className="h-8" onClick={clearAll}>
            Clear filters <X />
          </Button>
        )}
        <div className="ml-auto flex items-center gap-2">
          {can.export && (
            <Button
              variant="outline"
              size="sm"
              className="h-8"
              onClick={() => exportCsv(table.getFilteredRowModel().rows.map((r) => r.original.id))}
              disabled={filteredCount === 0}
            >
              <Download /> Export{hasFilters ? " filtered" : ""}
            </Button>
          )}
          <DataTableViewOptions table={table} labels={COLUMN_LABELS} />
          {can.create && <BulkImportDialog noun="user" endpoint="/api/v1/admin/users/import" addLabel="Add user" />}
          {can.create && (
            <Button
              size="sm"
              className="h-8"
              onClick={() => {
                setEditing(undefined);
                setFormKey((k) => k + 1);
                setFormOpen(true);
              }}
            >
              <UserPlus /> Add user
            </Button>
          )}
        </div>
      </div>

      {selectedRows.length > 0 && can.edit && (
        <div role="region" aria-label="Bulk actions" className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/50 px-3 py-2 text-sm">
          <span className="font-medium">{selectedRows.length} selected</span>
          <Button size="sm" variant="outline" className="h-7" onClick={() => setBulk("activate")}>Activate</Button>
          <Button size="sm" variant="outline" className="h-7" onClick={() => setBulk("deactivate")}>Deactivate</Button>
          <Button size="sm" variant="outline" className="h-7" onClick={() => setBulk("assign_role")}>Assign role</Button>
          <Button size="sm" variant="outline" className="h-7" onClick={() => setBulk("resend_invitation")}>Resend invitation</Button>
          {can.export && (
            <Button size="sm" variant="outline" className="h-7" onClick={() => exportCsv(selectedRows.map((u) => u.id))}>
              <Download /> Export selected
            </Button>
          )}
          <Button size="sm" variant="ghost" className="ml-auto h-7" onClick={() => table.resetRowSelection()}>
            Clear selection
          </Button>
        </div>
      )}

      <DataTable
        table={table}
        resizable
        columnCount={columns.length}
        empty={
          hasFilters ? (
            <EmptyState
              icon={Search}
              title="No users match your filters"
              description="Try a different search or clear the filters."
              action={<Button variant="outline" size="sm" onClick={clearAll}>Clear filters</Button>}
            />
          ) : (
            <EmptyState icon={Users} title="No users yet" description="Add the first user to get started." />
          )
        }
      />
      <DataTablePagination table={table} selectedCount={selectedRows.length} total={filteredCount} />

      <UserFormSheet
        key={formKey}
        open={formOpen}
        onOpenChange={setFormOpen}
        departments={departments}
        user={editing}
        canAssignAdministrator={can.assignAdministrator}
      />
      {dialog}
      <ConfirmDialog
        open={!!bulk}
        onOpenChange={(v) => !v && setBulk(null)}
        title={bulk ? BULK_COPY[bulk].title : ""}
        description={bulk ? `${BULK_COPY[bulk].description} (${selectedRows.length} user(s))` : ""}
        confirmLabel={bulk ? BULK_COPY[bulk].confirmLabel : ""}
        destructive={bulk ? BULK_COPY[bulk].destructive : false}
        pending={bulkPending}
        onConfirm={runBulk}
      >
        {bulk === "assign_role" && (
          <Select value={bulkRole} onValueChange={(v) => setBulkRole(v as Role)}>
            <SelectTrigger aria-label="Role to assign" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ROLES.filter((r) => r !== "STUDENT" && (r !== "ADMINISTRATOR" || can.assignAdministrator)).map((r) => (
                <SelectItem key={r} value={r}>
                  {ROLE_META[r].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </ConfirmDialog>
    </div>
  );
}

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}
function endOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999).getTime();
}
