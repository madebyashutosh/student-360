"use client";

import { createColumnHelper, useTable } from "@tanstack/react-table";
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  MoreHorizontal,
  Search,
  UserPlus,
  X,
  GraduationCap,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { useUserAction, USER_ACTIONS, availableActions } from "@/components/admin/users/user-actions";
import { BulkImportDialog } from "@/components/shared/bulk-import-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableFacetedFilter } from "@/components/data-table/faceted-filter";
import { dataTableFeatures, type DataTableFeatures } from "@/components/data-table/features";
import { FILTER_DOWNSTREAM, narrowStructure } from "@/modules/institution/shared";
import { DataTableViewOptions } from "@/components/data-table/view-options";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SearchInput } from "@/components/shared/search-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiRequest } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import {
  ACADEMIC_STATUSES,
  ACADEMIC_STATUS_BADGE,
  ACADEMIC_STATUS_LABELS,
  STUDENT_PAGE_SIZES,
  type AcademicStatus,
  type StudentFilterOptions,
  type StudentListResult,
  type StudentRow,
  type StudentSortKey,
} from "@/modules/students/shared";
import { ACCOUNT_STATUSES, STATUS_BADGE, STATUS_LABELS } from "@/modules/users/shared";
import { StudentFormSheet, type EditableStudent } from "./student-form-sheet";

const helper = createColumnHelper<DataTableFeatures, StudentRow>();

const COLUMN_LABELS: Record<string, string> = {
  student: "Student",
  admissionNumber: "Admission number",
  department: "Department",
  program: "Program",
  section: "Section",
  semester: "Semester",
  admissionYear: "Admission year",
  academicStatus: "Academic status",
  accountStatus: "Account status",
  email: "Login email",
};

const ALL = "all";
const SINGLE_FILTERS = ["school", "dept", "program", "year", "section", "semester"] as const;
type SingleFilter = (typeof SINGLE_FILTERS)[number];

interface Props {
  result: StudentListResult;
  options: StudentFilterOptions;
  sort: { key: StudentSortKey; dir: "asc" | "desc" };
  can: { create: boolean; edit: boolean; account: boolean };
}

export function StudentsTable({ result, options, sort, can }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const paramsKey = params.toString();
  const [isPending, startTransition] = useTransition();
  const { request: requestAccountAction, dialog: accountDialog } = useUserAction();

  const [search, setSearch] = useState(params.get("q") ?? "");
  const [formOpen, setFormOpen] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const [editing, setEditing] = useState<EditableStudent | undefined>();
  const [statusChange, setStatusChange] = useState<{ student: StudentRow; to: AcademicStatus } | null>(null);
  const [statusPending, setStatusPending] = useState(false);

  /** Pushes filter/sort/page state into the URL; the server component re-queries the database. */
  function update(changes: Record<string, string | null>, keepPage = false) {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(changes)) {
      if (v === null || v === "") next.delete(k);
      else next.set(k, v);
    }
    if (!keepPage) next.delete("page");
    startTransition(() => router.replace(`${pathname}?${next.toString()}`, { scroll: false }));
  }

  useEffect(() => {
    const current = params.get("q") ?? "";
    if (search.trim() === current) return;
    const t = setTimeout(() => update({ q: search.trim() || null }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const list = (key: string) => (params.get(key) ?? "").split(",").filter(Boolean);
  const single = (key: SingleFilter) => params.get(key) ?? ALL;
  const incompleteOnly = params.get("incomplete") === "1";
  const activeFilters =
    SINGLE_FILTERS.filter((k) => params.get(k)).length + (list("academic").length ? 1 : 0) + (list("account").length ? 1 : 0) + (incompleteOnly ? 1 : 0);
  const hasFilters = activeFilters > 0 || !!params.get("q");

  function clearAll() {
    setSearch("");
    const next = new URLSearchParams();
    const tab = params.get("tab");
    if (tab) next.set("tab", tab);
    startTransition(() => router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false }));
  }

  async function openEdit(student: StudentRow) {
    try {
      const profile = await apiRequest<EditableStudent>(`/api/v1/students/${student.id}`, "GET");
      setEditing(profile);
      setFormKey((k) => k + 1);
      setFormOpen(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load the student");
    }
  }

  async function applyStatus() {
    if (!statusChange) return;
    setStatusPending(true);
    try {
      await apiRequest(`/api/v1/students/${statusChange.student.id}/status`, "PATCH", { academicStatus: statusChange.to });
      toast.success("Academic status updated");
      setStatusChange(null);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not change the status");
    } finally {
      setStatusPending(false);
    }
  }

  const sortHeader = (key: StudentSortKey, title: string) => {
    const active = sort.key === key;
    return (
      <Button
        variant="ghost"
        size="sm"
        className="-ml-2 h-7 gap-1 px-2 font-medium"
        aria-label={`Sort by ${title}${active ? `, currently ${sort.dir === "asc" ? "ascending" : "descending"}` : ""}`}
        onClick={() => update({ sort: key, dir: active && sort.dir === "asc" ? "desc" : "asc" })}
      >
        {title}
        {active ? sort.dir === "asc" ? <ArrowUp /> : <ArrowDown /> : <ChevronsUpDown className="opacity-60" />}
      </Button>
    );
  };

  const columns = useMemo(
    () =>
      helper.columns([
        helper.display({
          id: "student",
          size: 260,
          minSize: 180,
          maxSize: 480,
          header: () => sortHeader("name", "Student"),
          cell: ({ row }) => {
            const s = row.original;
            return (
              <div className="flex min-w-0 items-center gap-2.5">
                <UserAvatar name={s.name} image={s.image} thumb className="size-8" />
                <div className="min-w-0">
                  <Link href={`/students/${s.id}`} className="block truncate font-medium hover:underline focus-visible:underline">
                    {s.name}
                  </Link>
                  <span className="block font-mono text-xs text-muted-foreground">{s.institutionalId ?? "No ID"}</span>
                </div>
              </div>
            );
          },
          enableHiding: false,
        }),
        helper.display({
          id: "email",
          size: 240,
          minSize: 150,
          maxSize: 420,
          header: () => "Login email",
          cell: ({ row }) => <span className="block truncate text-muted-foreground">{row.original.email}</span>,
        }),
        helper.display({
          id: "admissionNumber",
          size: 200,
          minSize: 140,
          maxSize: 300,
          header: () => sortHeader("admissionNumber", "Admission number"),
          cell: ({ row }) => <span className="font-mono text-xs">{row.original.admissionNumber}</span>,
        }),
        helper.display({
          id: "department",
          size: 190,
          minSize: 130,
          maxSize: 360,
          header: () => "Department",
          cell: ({ row }) => <span className="block truncate">{row.original.department?.name ?? "—"}</span>,
        }),
        helper.display({ id: "program", size: 160, minSize: 100, maxSize: 260, header: () => "Program", cell: ({ row }) => <span className="block truncate">{row.original.program?.name ?? "—"}</span> }),
        helper.display({ id: "section", size: 100, minSize: 80, maxSize: 200, header: () => "Section", cell: ({ row }) => row.original.section ?? "—" }),
        helper.display({
          id: "semester",
          size: 120,
          minSize: 100,
          maxSize: 220,
          header: () => sortHeader("semester", "Semester"),
          cell: ({ row }) => row.original.semester ?? "—",
        }),
        helper.display({
          id: "admissionYear",
          size: 150,
          minSize: 120,
          maxSize: 240,
          header: () => sortHeader("admissionYear", "Admission year"),
          cell: ({ row }) => row.original.admissionYear,
        }),
        helper.display({
          id: "academicStatus",
          size: 160,
          minSize: 130,
          maxSize: 260,
          header: () => "Academic status",
          cell: ({ row }) => (
            <StatusBadge status={ACADEMIC_STATUS_BADGE[row.original.academicStatus]}>
              {ACADEMIC_STATUS_LABELS[row.original.academicStatus]}
            </StatusBadge>
          ),
        }),
        helper.display({
          id: "accountStatus",
          size: 160,
          minSize: 130,
          maxSize: 260,
          header: () => "Account status",
          cell: ({ row }) => (
            <StatusBadge status={STATUS_BADGE[row.original.accountStatus]}>{STATUS_LABELS[row.original.accountStatus]}</StatusBadge>
          ),
        }),
        helper.display({
          id: "actions",
          size: 120,
          enableResizing: false,
          header: () => <span className="sr-only">Actions</span>,
          cell: ({ row }) => {
            const s = row.original;
            const target = { id: s.id, name: s.name, email: s.email, status: s.accountStatus };
            const accountActions = can.account ? availableActions(target) : [];
            return (
              <div className="flex items-center justify-end gap-1">
                <Button asChild variant="ghost" size="sm" className="hidden h-7 lg:inline-flex">
                  <Link href={`/students/${s.id}`}>View</Link>
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="size-8" aria-label={`Actions for ${s.name}`}>
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuLabel>Actions</DropdownMenuLabel>
                    <DropdownMenuItem asChild><Link href={`/students/${s.id}`}>View profile</Link></DropdownMenuItem>
                    <DropdownMenuItem asChild><Link href={`/students/${s.id}?tab=timeline`}>View activity</Link></DropdownMenuItem>
                    {can.edit && (
                      <>
                        <DropdownMenuItem onSelect={() => void openEdit(s)}>Edit student</DropdownMenuItem>
                        <DropdownMenuSub>
                          <DropdownMenuSubTrigger>Change academic status</DropdownMenuSubTrigger>
                          <DropdownMenuSubContent>
                            {ACADEMIC_STATUSES.filter((a) => a !== s.academicStatus).map((a) => (
                              <DropdownMenuItem key={a} onSelect={() => setStatusChange({ student: s, to: a })}>
                                {ACADEMIC_STATUS_LABELS[a]}
                              </DropdownMenuItem>
                            ))}
                          </DropdownMenuSubContent>
                        </DropdownMenuSub>
                      </>
                    )}
                    {accountActions.length > 0 && <DropdownMenuSeparator />}
                    {accountActions.map((a) => (
                      <DropdownMenuItem
                        key={a}
                        variant={USER_ACTIONS[a].destructive ? "destructive" : "default"}
                        onSelect={() => requestAccountAction(target, a)}
                      >
                        {USER_ACTIONS[a].label}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            );
          },
          enableHiding: false,
        }),
      ]),
    // sort and permissions are the only inputs the cell renderers close over
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sort.key, sort.dir, can.edit, can.account, paramsKey],
  );

  const table = useTable({
    features: dataTableFeatures,
    columns,
    data: result.items,
    getRowId: (row) => row.id,
    columnResizeMode: "onChange",
    manualPagination: true,
    manualSorting: true,
    manualFiltering: true,
    rowCount: result.total,
    initialState: { columnVisibility: { admissionYear: false, email: false } },
  });

  const selectFilter = (key: SingleFilter, label: string, values: { value: string; label: string }[]) => (
    <Select value={single(key)} onValueChange={(v) => update({ [key]: v === ALL ? null : v, ...Object.fromEntries((FILTER_DOWNSTREAM[key] ?? []).map((k) => [k, null])) })}>
      <SelectTrigger size="sm" className={cn("h-8 w-auto min-w-28 gap-1", params.get(key) && "border-informational")} aria-label={label}>
        <span className="text-muted-foreground">{label}:</span>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>All</SelectItem>
        {values.map((v) => <SelectItem key={v.value} value={v.value}>{v.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );

  const first = result.total === 0 ? 0 : (result.page - 1) * result.pageSize + 1;
  const last = Math.min(result.page * result.pageSize, result.total);
  const narrowed = narrowStructure(options.structure, { school: params.get("school"), dept: params.get("dept"), program: params.get("program"), year: params.get("year") });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          value={search}
          onValueChange={setSearch}
          placeholder="Search name, ID, admission no. or email"
          aria-label="Search students"
          className="w-full sm:w-72"
          inputClassName="h-8"
        />
        {selectFilter("school", "School", options.schools.map((s) => ({ value: s.id, label: s.name })))}
        {selectFilter("dept", "Department", narrowed.departments.map((d) => ({ value: d.id, label: d.name })))}
        {selectFilter("program", "Program", narrowed.programs.map((p) => ({ value: p.id, label: p.name })))}
        {selectFilter("year", "Admission year", narrowed.years.map((y) => ({ value: String(y), label: String(y) })))}
        {selectFilter("section", "Section", narrowed.sections)}
        {selectFilter("semester", "Semester", narrowed.semesters.map((s) => ({ value: String(s), label: String(s) })))}
        <DataTableFacetedFilter
          title="Academic"
          selected={list("academic")}
          onChange={(v) => update({ academic: v.join(",") || null })}
          options={ACADEMIC_STATUSES.map((s) => ({ value: s, label: ACADEMIC_STATUS_LABELS[s] }))}
        />
        <DataTableFacetedFilter
          title="Account"
          selected={list("account")}
          onChange={(v) => update({ account: v.join(",") || null })}
          options={ACCOUNT_STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] }))}
        />
        <Button
          variant={incompleteOnly ? "secondary" : "outline"}
          size="sm"
          className="h-8"
          aria-pressed={incompleteOnly}
          title="Missing contact, guardian, section, semester or date of birth"
          onClick={() => update({ incomplete: incompleteOnly ? null : "1" })}
        >
          Incomplete profiles
          {incompleteOnly && <X aria-hidden />}
        </Button>
        {hasFilters && (
          <Button variant="ghost" size="sm" className="h-8" onClick={clearAll}>
            Clear filters{activeFilters > 0 ? ` (${activeFilters})` : ""} <X />
          </Button>
        )}
        <div className="ml-auto flex items-center gap-2">
          <DataTableViewOptions table={table} labels={COLUMN_LABELS} />
          {can.create && <BulkImportDialog noun="student" endpoint="/api/v1/students/import" addLabel="Add student" />}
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
              <UserPlus /> Add student
            </Button>
          )}
        </div>
      </div>

      <div aria-busy={isPending} className={cn("transition-opacity", isPending && "opacity-60")}>
        <DataTable
          table={table}
          resizable
          columnCount={table.getVisibleLeafColumns().length}
          empty={
            hasFilters ? (
              <EmptyState
                icon={Search}
                title="No students match your filters"
                description="Try a different search or clear the filters."
                action={<Button variant="outline" size="sm" onClick={clearAll}>Clear filters</Button>}
              />
            ) : (
              <EmptyState icon={GraduationCap} title="No students yet" description="Add the first student to start the directory." />
            )
          }
        />
      </div>

      <div className="flex flex-col gap-3 px-1 text-sm sm:flex-row sm:items-center sm:justify-between">
        <p className="text-muted-foreground" aria-live="polite">
          {result.total === 0 ? "No students" : `Showing ${first}–${last} of ${result.total}`}
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium">Rows per page</span>
            <Select value={String(result.pageSize)} onValueChange={(v) => update({ size: v })}>
              <SelectTrigger size="sm" className="w-[4.5rem]" aria-label="Rows per page"><SelectValue /></SelectTrigger>
              <SelectContent side="top">
                {STUDENT_PAGE_SIZES.map((s) => <SelectItem key={s} value={String(s)}>{s}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <span className="text-xs font-medium">Page {result.page} of {result.pageCount}</span>
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon" className="size-8" aria-label="Previous page" disabled={result.page <= 1} onClick={() => update({ page: String(result.page - 1) }, true)}>
              <ChevronLeft />
            </Button>
            <Button variant="outline" size="icon" className="size-8" aria-label="Next page" disabled={result.page >= result.pageCount} onClick={() => update({ page: String(result.page + 1) }, true)}>
              <ChevronRight />
            </Button>
          </div>
        </div>
      </div>

      <StudentFormSheet key={formKey} open={formOpen} onOpenChange={setFormOpen} options={options} student={editing} />
      {accountDialog}
      <ConfirmDialog
        open={!!statusChange}
        onOpenChange={(v) => !v && setStatusChange(null)}
        title="Change academic status?"
        description={
          statusChange
            ? `${statusChange.student.name} will change from ${ACADEMIC_STATUS_LABELS[statusChange.student.academicStatus]} to ${ACADEMIC_STATUS_LABELS[statusChange.to]}. Login access and all academic records are unaffected.`
            : ""
        }
        confirmLabel="Change status"
        pending={statusPending}
        onConfirm={applyStatus}
      />
    </div>
  );
}
