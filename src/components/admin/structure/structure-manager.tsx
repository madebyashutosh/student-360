"use client";

import { HelpHint } from "@/components/shared/help-hint";
import { Network, Pencil, Plus, Power, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DeleteImpactDialog } from "@/components/shared/delete-impact-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { SearchInput } from "@/components/shared/search-input";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SEMESTER_DEFINITION_NOTE } from "@/components/shared/academic-periods-guide";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import type { DeletionResourceType } from "@/lib/deletion";
import {
  SECTION_STATUS_LABELS,
  admissionYearLabel,
  type DepartmentRow,
  type Page,
  type ProgramRow,
  type SectionRow,
  type SchoolRow,
  type SemesterRow,
  type StructureKind,
  type StructureTree,
} from "@/modules/institution/shared";

interface Props {
  tree: StructureTree;
  /** Which entity kinds this view manages; the Hierarchy and Academic Periods tabs each show a subset. */
  kinds?: StructureKind[];
  initialKind?: StructureKind;
  /** Open the create dialog on load (quick actions link here with `?new=1`). */
  openCreate?: boolean;
  can: { create: boolean; edit: boolean; manage: boolean };
}

type Row = SchoolRow | DepartmentRow | ProgramRow | SectionRow | SemesterRow;

export const KIND_META: Record<StructureKind, { label: string; singular: string; empty: string }> = {
  schools: { label: "Schools", singular: "school", empty: "Create the first school to start building the institutional structure." },
  departments: { label: "Departments", singular: "department", empty: "Departments belong to a school. Create a school first, then add departments." },
  programs: { label: "Programs", singular: "program", empty: "Programs belong to a department. Add departments first." },
  sections: { label: "Sections", singular: "section", empty: "Sections belong to a program. Add a program first, then create its sections." },
  semesters: { label: "Semesters", singular: "semester", empty: "Define the semester structure each department follows." },
};
const TAB_HELP = { schools: "structureSchools", departments: "structureSchools", programs: "structurePrograms", sections: "structureSections", semesters: "structureSemesters" } as const;
export const DELETION_TYPE = { schools: "school", departments: "department", programs: "program", sections: "section", semesters: "semester" } as const satisfies Record<StructureKind, DeletionResourceType>;
const ALL_KINDS = Object.keys(KIND_META) as StructureKind[];

const ALL = "__all__";
export const errorOf = (err: unknown, fallback: string) => (err instanceof ApiClientError ? err.message : fallback);
const rowName = (row: Row) => (row as { name: string }).name;
export const capital = (s: string) => `${s[0].toUpperCase()}${s.slice(1)}`;

export function StructureManager({ tree, can, kinds = ALL_KINDS, initialKind, openCreate }: Props) {
  const KINDS = kinds;
  // Only the first panel opens its dialog; switching entity types must not reopen it.
  const [creating, setCreating] = useState(!!openCreate);
  const [kind, setKind] = useState<StructureKind>(initialKind && kinds.includes(initialKind) ? initialKind : kinds[0]);
  const count = (k: StructureKind) => {
    const list: { isActive: boolean }[] = tree[k];
    return [list.filter((x) => x.isActive).length, list.length] as const;
  };
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-3 lg:grid-cols-6">
        {KINDS.map((k) => {
          const [active, total] = count(k);
          return (
            <div key={k} className="bg-card px-4 py-3">
              <dt className="text-xs text-muted-foreground">{KIND_META[k].label}</dt>
              <dd className="text-lg font-semibold tabular-nums">{active}<span className="ml-1 text-xs font-normal text-muted-foreground">of {total} active</span></dd>
            </div>
          );
        })}
      </dl>
      <Tabs value={kind} onValueChange={(v) => { setCreating(false); setKind(v as StructureKind); }}>
        <TabsList>
          {KINDS.map((k) => <TabsTrigger key={k} value={k}>{KIND_META[k].label}</TabsTrigger>)}
        </TabsList>
      </Tabs>
      <HelpHint to={TAB_HELP[kind]} />
      <EntityPanel key={kind} kind={kind} tree={tree} can={can} openCreate={creating && can.create} />
    </div>
  );
}

function EntityPanel({ kind, tree, can, openCreate }: { kind: StructureKind; tree: StructureTree; can: Props["can"]; openCreate: boolean }) {
  const router = useRouter();
  const meta = KIND_META[kind];
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [parent, setParent] = useState({ schoolId: "", departmentId: "", programId: "", year: "" });
  const [status, setStatus] = useState("");
  const [pageNo, setPageNo] = useState(1);
  const [data, setData] = useState<Page<Row> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloads, setReloads] = useState(0);
  const [form, setForm] = useState<{ open: boolean; row: Row | null }>({ open: openCreate, row: null });
  const [confirm, setConfirm] = useState<{ row: Row; action: "toggle" } | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => { setDebouncedQ(q); setPageNo(1); }, 250);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    const params = new URLSearchParams({ page: String(pageNo), size: "20" });
    if (debouncedQ) params.set("q", debouncedQ);
    if (status) params.set("status", status);
    if (parent.schoolId && kind === "departments") params.set("schoolId", parent.schoolId);
    if (parent.departmentId && (kind === "programs" || kind === "sections" || kind === "semesters")) params.set("departmentId", parent.departmentId);
    if (parent.programId && kind === "sections") params.set("programId", parent.programId);
    if (parent.year && kind === "sections") params.set("year", parent.year);
    let stale = false;
    apiRequest<Page<Row>>(`/api/v1/admin/structure/${kind}?${params}`, "GET")
      .then((d) => { if (!stale) { setData(d); setLoadError(null); } })
      .catch((e) => { if (!stale) setLoadError(errorOf(e, "Could not load the list.")); });
    return () => { stale = true; };
  }, [kind, debouncedQ, status, parent, pageNo, reloads]);

  const refresh = useCallback(() => { setReloads((n) => n + 1); router.refresh(); }, [router]);

  const submitConfirm = async () => {
    if (!confirm) return;
    setPending(true);
    try {
      const { row } = confirm;
      await apiRequest(`/api/v1/admin/structure/${kind}/${row.id}/active`, "PUT", { isActive: !row.isActive });
      toast.success(row.isActive ? (archiveWord ? "Archived" : "Deactivated") : (archiveWord ? "Restored" : "Activated"));
      setConfirm(null);
      refresh();
    } catch (e) {
      toast.error(errorOf(e, "The change could not be saved."));
      setConfirm(null);
    } finally {
      setPending(false);
    }
  };

  const filtered = !!(debouncedQ || status || parent.schoolId || parent.departmentId || parent.programId || parent.year);
  const setP = (patch: Partial<typeof parent>) => { setParent((p) => ({ ...p, ...patch })); setPageNo(1); };
  const programChoices = tree.programs.filter((p) => !parent.departmentId || p.departmentId === parent.departmentId);
  const yearChoices = [...new Set(tree.sections.filter((c) => !parent.programId || c.programId === parent.programId).map((c) => c.admissionYear))].sort((a, b) => b - a);
  const archiveWord = kind === "sections";
  const target = confirm ? `"${rowName(confirm.row)}"` : "";

  return (
    <section className="space-y-3" aria-label={meta.label}>
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput className="w-full sm:w-64" aria-label={`Search ${meta.label.toLowerCase()}`} placeholder={`Search ${meta.label.toLowerCase()}`} value={q} onValueChange={setQ} />
        {kind === "departments" && (
          <FilterSelect label="School" all="All schools" value={parent.schoolId} onChange={(v) => setP({ schoolId: v })} options={tree.schools.map((s) => ({ value: s.id, label: s.name }))} />
        )}
        {(kind === "programs" || kind === "sections" || kind === "semesters") && (
          <FilterSelect label="Department" all="All departments" value={parent.departmentId} onChange={(v) => setP({ departmentId: v, programId: "", year: "" })} options={tree.departments.map((d) => ({ value: d.id, label: d.name }))} />
        )}
        {kind === "sections" && (
          <>
            <FilterSelect label="Program" all="All programs" value={parent.programId} onChange={(v) => setP({ programId: v, year: "" })} options={programChoices.map((p) => ({ value: p.id, label: p.name }))} />
            <FilterSelect label="Admission year" all="All admission years" value={parent.year} onChange={(v) => setP({ year: v })} options={yearChoices.map((y) => ({ value: String(y), label: String(y) }))} />
          </>
        )}
        <FilterSelect label="Status" all="Any status" value={status} onChange={(v) => { setStatus(v); setPageNo(1); }} options={[{ value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }]} />
        {can.create && (
          <Button className="ml-auto" onClick={() => setForm({ open: true, row: null })}><Plus /> New {meta.singular}</Button>
        )}
      </div>

      {loadError ? (
        <p role="alert" className="text-sm text-destructive">{loadError}</p>
      ) : !data ? (
        <div className="space-y-2" aria-busy="true"><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /></div>
      ) : data.items.length === 0 ? (
        <EmptyState icon={Network} title={filtered ? `No ${meta.label.toLowerCase()} match the filters` : `No ${meta.label.toLowerCase()} yet`} description={filtered ? "Try clearing the search or filters." : meta.empty} />
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>{header(kind)}</TableHeader>
            <TableBody>
              {data.items.map((row) => (
                <TableRow key={row.id}>
                  {cells(kind, row)}
                  <TableCell>{statusBadge(kind, row)}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="ghost" asChild><Link href={`/admin/structure?tab=references&kind=${kind}&id=${row.id}`}>References</Link></Button>
                      {can.edit && (
                        <>
                          <Button size="icon-sm" variant="ghost" aria-label={`Edit ${rowName(row)}`} onClick={() => setForm({ open: true, row })}><Pencil /></Button>
                          <Button size="icon-sm" variant="ghost" aria-label={`${row.isActive ? (archiveWord ? "Archive" : "Deactivate") : (archiveWord ? "Restore" : "Activate")} ${rowName(row)}`} onClick={() => setConfirm({ row, action: "toggle" })}><Power /></Button>
                        </>
                      )}
                      {can.manage && <Button size="icon-sm" variant="ghost" aria-label={`Delete ${rowName(row)}`} onClick={() => setDeleting(row)}><Trash2 /></Button>}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="flex items-center justify-between border-t px-3 py-2 text-xs text-muted-foreground">
            <span>{data.total.toLocaleString()} total</span>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" disabled={data.page <= 1} onClick={() => setPageNo(data.page - 1)}>Previous</Button>
              <span className="tabular-nums">Page {data.page} of {Math.max(data.pageCount, 1)}</span>
              <Button size="sm" variant="outline" disabled={data.page >= data.pageCount} onClick={() => setPageNo(data.page + 1)}>Next</Button>
            </div>
          </div>
        </div>
      )}

      <EntityDialog kind={kind} tree={tree} state={form} onClose={() => setForm({ open: false, row: null })} onSaved={refresh} />

      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        pending={pending}
        destructive={confirm?.row.isActive}
        title={confirm?.row.isActive ? `${archiveWord ? "Archive" : "Deactivate"} ${meta.singular}?` : `${archiveWord ? "Restore" : "Activate"} ${meta.singular}?`}
        description={
          confirm?.row.isActive
              ? <>{target} can no longer be selected for new assignments. Existing students, results and history keep their records. <HelpHint to="structureSafeguards" /></>
              : `${target} becomes selectable for new assignments again.`
        }
        confirmLabel={confirm?.row.isActive ? (archiveWord ? "Archive" : "Deactivate") : (archiveWord ? "Restore" : "Activate")}
        onConfirm={submitConfirm}
      />

      {deleting && (
        <DeleteImpactDialog
          open
          onOpenChange={(o) => !o && setDeleting(null)}
          target={{ type: DELETION_TYPE[kind], id: deleting.id, kindLabel: capital(meta.singular), name: rowName(deleting) }}
          deleteUrl={`/api/v1/admin/structure/${kind}/${deleting.id}`}
          simpleDescription={`"${rowName(deleting)}" will be permanently deleted. Nothing else is deleted with it.`}
          onDeleted={refresh}
        />
      )}
    </section>
  );
}

function FilterSelect({ label, all, value, onChange, options }: { label: string; all: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <Select value={value || ALL} onValueChange={(v) => onChange(v === ALL ? "" : v)}>
      <SelectTrigger className="w-44" aria-label={`Filter by ${label.toLowerCase()}`}><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{all}</SelectItem>
        {options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

const head = (...labels: string[]) => (
  <TableRow>
    {labels.map((l) => <TableHead key={l}>{l}</TableHead>)}
    <TableHead>Status</TableHead>
    <TableHead className="w-28 text-right"><span className="sr-only">Actions</span></TableHead>
  </TableRow>
);

function header(kind: StructureKind) {
  switch (kind) {
    case "schools": return head("Code", "Name", "Departments");
    case "departments": return head("Code", "Name", "School", "Programs", "Sections", "Students");
    case "programs": return head("Code", "Name", "Department", "Sections", "Students", "Offerings");
    case "sections": return head("Section", "Program", "Department", "Admission year", "Graduation year", "Students");
    case "semesters": return head("Number", "Display name", "Department");
  }
}

const mono = (v: string) => <TableCell className="font-mono text-xs">{v}</TableCell>;
const num = (v: number) => <TableCell className="tabular-nums">{v}</TableCell>;
const txt = (v: string | null) => <TableCell className="max-w-64 truncate">{v ?? "—"}</TableCell>;

function cells(kind: StructureKind, row: Row) {
  switch (kind) {
    case "schools": { const r = row as SchoolRow; return <>{mono(r.code)}{txt(r.name)}{num(r.departments)}</>; }
    case "departments": { const r = row as DepartmentRow; return <>{mono(r.code)}{txt(r.name)}{txt(r.schoolName)}{num(r.programs)}{num(r.sections)}{num(r.students)}</>; }
    case "programs": { const r = row as ProgramRow; return <>{mono(r.code)}{txt(r.name)}{txt(r.departmentName)}{num(r.sections)}{num(r.students)}{num(r.offerings)}</>; }
    case "sections": { const r = row as SectionRow; return <>{txt(`Section ${r.name}`)}{txt(r.programName)}{txt(r.departmentName)}{num(r.admissionYear)}{txt(r.expectedGraduationYear ? String(r.expectedGraduationYear) : null)}{num(r.students)}</>; }
    case "semesters": { const r = row as SemesterRow; return <>{num(r.number)}{txt(r.name)}{txt(r.departmentName)}</>; }
  }
}

function statusBadge(kind: StructureKind, row: Row) {
  if (!row.isActive) return <StatusBadge status="neutral">{kind === "sections" ? "Archived" : "Inactive"}</StatusBadge>;
  if (kind === "sections" && (row as SectionRow).status === "COMPLETED") return <StatusBadge status="info">{SECTION_STATUS_LABELS.COMPLETED}</StatusBadge>;
  return <StatusBadge status="success">Active</StatusBadge>;
}

type Fields = Record<string, string>;

/** The fields the edit form reads; full list rows and hierarchy nodes both satisfy it. */
export interface EditRow {
  id: string;
  code?: string;
  name: string;
  description?: string | null;
  schoolId?: string | null;
  departmentId?: string;
  programId?: string;
  admissionYear?: number;
  expectedGraduationYear?: number | null;
  number?: number;
}
const blank = (): Fields => ({ code: "", name: "", description: "", schoolId: "", departmentId: "", programId: "", admissionYear: "", expectedGraduationYear: "", number: "", count: "" });

function initialFields(kind: StructureKind, row: EditRow | null, defaults: Fields = {}): Fields {
  const base: Fields = { ...blank(), ...defaults };
  if (!row) return base;
  const common = { ...base, code: row.code ?? "", name: row.name, description: row.description ?? "" };
  switch (kind) {
    case "schools": return common;
    case "departments": return { ...common, schoolId: row.schoolId ?? "" };
    case "programs": return { ...common, departmentId: row.departmentId ?? "" };
    case "sections": return { ...base, name: row.name, departmentId: row.departmentId ?? "", programId: row.programId ?? "", admissionYear: String(row.admissionYear ?? ""), expectedGraduationYear: row.expectedGraduationYear ? String(row.expectedGraduationYear) : "" };
    case "semesters": return { ...base, name: row.name, departmentId: row.departmentId ?? "", number: String(row.number ?? "") };
  }
}

/** `defaults` pre-fills a new entry, e.g. its parent when adding a child from the hierarchy map. */
export function EntityDialog({ kind, tree, state, defaults, onClose, onSaved }: { kind: StructureKind; tree: StructureTree; state: { open: boolean; row: EditRow | null }; defaults?: Fields; onClose: () => void; onSaved: () => void }) {
  const meta = KIND_META[kind];
  const { row } = state;
  const [f, setF] = useState<Fields>(blank);
  const [seed, setSeed] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [bulk, setBulk] = useState(false);

  const key = state.open ? (row?.id ?? "new") : null;
  if (key !== seed) {
    setSeed(key);
    if (state.open) { setF(initialFields(kind, row, defaults)); setErrors({}); setError(null); setBulk(false); }
  }
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((p) => ({ ...p, [k]: e.target.value }));
  const text = (k: string, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <div className="space-y-1.5">
      <Label htmlFor={`st-${k}`}>{label}</Label>
      <Input id={`st-${k}`} value={f[k]} onChange={set(k)} aria-invalid={!!errors[k]} {...props} />
      {errors[k] && <p className="text-xs text-destructive">{errors[k]}</p>}
    </div>
  );
  const area = (
    <div className="space-y-1.5 sm:col-span-2">
      <Label htmlFor="st-description">Description (optional)</Label>
      <Textarea id="st-description" value={f.description} onChange={set("description")} />
    </div>
  );
  const pick = (k: string, label: string, options: { value: string; label: string }[], locked = false) => (
    <div className="space-y-1.5">
      <Label htmlFor={`st-${k}`}>{label}</Label>
      <Select value={f[k]} onValueChange={(v) => setF((p) => ({ ...p, [k]: v }))} disabled={locked}>
        <SelectTrigger id={`st-${k}`} className="w-full" aria-invalid={!!errors[k]}><SelectValue placeholder={`Select ${label.toLowerCase()}`} /></SelectTrigger>
        <SelectContent>{options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
      </Select>
      {errors[k] && <p className="text-xs text-destructive">{errors[k]}</p>}
    </div>
  );

  const schoolOpts = tree.schools.filter((s) => s.isActive || s.id === f.schoolId).map((s) => ({ value: s.id, label: s.name }));
  const deptOpts = tree.departments.filter((d) => d.isActive || d.id === f.departmentId).map((d) => ({ value: d.id, label: d.name }));
  const sectionProgramOpts = tree.programs.filter((p) => p.isActive || p.id === f.programId).map((p) => ({ value: p.id, label: `${p.name} · ${tree.departments.find((d) => d.id === p.departmentId)?.name ?? ""}` }));

  const payload = (): unknown => {
    const optional = (v: string) => (v.trim() === "" ? null : v.trim());
    switch (kind) {
      case "schools": return { code: f.code, name: f.name, description: f.description };
      case "departments": return { schoolId: f.schoolId, code: f.code, name: f.name, description: f.description };
      case "programs": return row ? { code: f.code, name: f.name, description: f.description } : { departmentId: f.departmentId, code: f.code, name: f.name, description: f.description };
      case "sections": return row ? { name: f.name, expectedGraduationYear: optional(f.expectedGraduationYear) } : { programId: f.programId, name: f.name, admissionYear: f.admissionYear, expectedGraduationYear: optional(f.expectedGraduationYear) };
      case "semesters":
        if (row) return { name: f.name };
        return { departmentId: f.departmentId, name: f.name || undefined, ...(bulk ? { count: f.count } : { number: f.number }) };
    }
  };

  const save = async () => {
    setBusy(true); setErrors({}); setError(null);
    try {
      await apiRequest(row ? `/api/v1/admin/structure/${kind}/${row.id}` : `/api/v1/admin/structure/${kind}`, row ? "PATCH" : "POST", payload());
      toast.success(row ? "Changes saved" : `${capital(meta.singular)} created`);
      onClose();
      onSaved();
    } catch (e) {
      if (e instanceof ApiClientError && Object.keys(e.fieldErrors).length) setErrors(e.fieldErrors);
      setError(errorOf(e, "The change could not be saved."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={state.open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{row ? `Edit ${meta.singular}` : `New ${meta.singular}`}</DialogTitle>
          <DialogDescription>{row ? "Changes are audited. Renames carry over to current student mappings; closed history is kept." : kind === "semesters" ? SEMESTER_DEFINITION_NOTE : "Newly created entries appear in dropdowns and filters straight away."}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          {kind === "schools" && <>{text("code", "Code")}{text("name", "Name")}{area}</>}
          {kind === "departments" && <>{pick("schoolId", "School", schoolOpts)}{text("code", "Code")}<div className="sm:col-span-2">{text("name", "Name")}</div>{area}</>}
          {kind === "programs" && <>
            <div className="sm:col-span-2">{pick("departmentId", "Department", deptOpts, !!row)}</div>
            {text("code", "Code")}{text("name", "Name")}{area}
          </>}
          {kind === "sections" && <>
            <div className="sm:col-span-2">{pick("programId", "Program", sectionProgramOpts, !!row)}</div>
            {text("name", "Section name", { placeholder: "A" })}
            {text("admissionYear", "Admission year", { inputMode: "numeric", disabled: !!row })}
            {text("expectedGraduationYear", "Expected graduation year (optional)", { inputMode: "numeric" })}
            <p className="text-xs text-muted-foreground sm:col-span-2">
              {row ? `${admissionYearLabel(Number(f.admissionYear))}: the program and admission year cannot change once the section exists.` : "The section name only needs to be unique within this program and admission year. Section A of 2025 and Section A of 2026 are different sections."}
            </p>
          </>}
          {kind === "semesters" && <>
            <div className="sm:col-span-2">{pick("departmentId", "Department", deptOpts, !!row)}</div>
            {!row && !bulk && text("number", "Semester number", { inputMode: "numeric" })}
            {!row && bulk && text("count", "How many to add", { inputMode: "numeric" })}
            {!bulk && text("name", row ? "Display name" : "Display name (optional)")}
            {!row && <button type="button" className="text-left text-xs text-informational underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring sm:col-span-2" onClick={() => setBulk((b) => !b)}>{bulk ? "Add a single semester instead" : "Add several semesters at once"}</button>}
          </>}
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
