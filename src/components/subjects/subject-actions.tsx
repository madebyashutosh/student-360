"use client";

import { Archive, ArchiveRestore, Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DeleteImpactDialog } from "@/components/shared/delete-impact-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import { CATEGORY_LABELS, SUBJECT_CATEGORIES, type OfferingRow, type SubjectRow, type SubjectUsage } from "@/modules/subjects/shared";

const errorOf = (e: unknown, fallback: string) => (e instanceof ApiClientError ? e.message : fallback);
const NONE = "__none__";

export interface StructureOptions {
  departments: { id: string; name: string }[];
  programs: { id: string; name: string; departmentId: string }[];
  sections: { id: string; name: string; programId: string; admissionYear: number }[];
}

function Field({ id, label, error, children }: { id: string; label: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

function Choice({ id, value, onChange, options, placeholder, optional }: { id: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; placeholder: string; optional?: string }) {
  return (
    <Select value={value || (optional ? NONE : "")} onValueChange={(v) => onChange(v === NONE ? "" : v)}>
      <SelectTrigger id={id} className="w-full"><SelectValue placeholder={placeholder} /></SelectTrigger>
      <SelectContent>
        {optional && <SelectItem value={NONE}>{optional}</SelectItem>}
        {options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

/** Create or edit a catalogue subject. */
export function SubjectFormDialog({ subject, departments, subjects, trigger }: { subject?: SubjectRow; departments: StructureOptions["departments"]; subjects: { id: string; code: string; name: string }[]; trigger: React.ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const init = () => ({
    code: subject?.code ?? "", name: subject?.name ?? "", description: subject?.description ?? "", category: subject?.category ?? "THEORY",
    credits: String(subject?.credits ?? 3), semester: String(subject?.typicalSemester ?? 1), departmentId: subject?.departmentId ?? "", prerequisiteId: "",
  });
  const [f, setF] = useState(init);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((p) => ({ ...p, [k]: e.target.value }));

  const save = async () => {
    setBusy(true); setErrors({}); setError(null);
    try {
      const body = { code: f.code, name: f.name, description: f.description, category: f.category, credits: f.credits, semester: f.semester, ...(subject ? {} : { departmentId: f.departmentId, prerequisiteIds: f.prerequisiteId ? [f.prerequisiteId] : [] }) };
      await apiRequest(subject ? `/api/v1/subjects/${subject.id}` : "/api/v1/subjects", subject ? "PATCH" : "POST", body);
      toast.success(subject ? "Subject updated" : "Subject created");
      setOpen(false);
      router.refresh();
    } catch (e) {
      if (e instanceof ApiClientError && Object.keys(e.fieldErrors).length) setErrors(e.fieldErrors);
      setError(errorOf(e, "The subject could not be saved."));
    } finally { setBusy(false); }
  };

  return (
    <>
      <span onClick={() => { setF(init()); setErrors({}); setError(null); setOpen(true); }}>{trigger}</span>
      <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{subject ? `Edit ${subject.code}` : "New subject"}</DialogTitle>
            <DialogDescription>A subject exists once for the whole institution. Where it is taught is set separately as offerings.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="sub-code" label="Subject code" error={errors.code}><Input id="sub-code" value={f.code} onChange={set("code")} /></Field>
            <Field id="sub-name" label="Name" error={errors.name}><Input id="sub-name" value={f.name} onChange={set("name")} /></Field>
            {!subject && (
              <div className="sm:col-span-2">
                <Field id="sub-dept" label="Home department" error={errors.departmentId}>
                  <Choice id="sub-dept" value={f.departmentId} onChange={(v) => setF((p) => ({ ...p, departmentId: v }))} options={departments.map((d) => ({ value: d.id, label: d.name }))} placeholder="Select department" />
                </Field>
              </div>
            )}
            <Field id="sub-cat" label="Category">
              <Choice id="sub-cat" value={f.category} onChange={(v) => setF((p) => ({ ...p, category: v as typeof f.category }))} options={SUBJECT_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c] }))} placeholder="Category" />
            </Field>
            <Field id="sub-credits" label="Credits" error={errors.credits}><Input id="sub-credits" inputMode="decimal" value={f.credits} onChange={set("credits")} /></Field>
            <Field id="sub-sem" label="Typical semester" error={errors.semester}><Input id="sub-sem" inputMode="numeric" value={f.semester} onChange={set("semester")} /></Field>
            {!subject && (
              <Field id="sub-prereq" label="Prerequisite (optional)">
                <Choice id="sub-prereq" value={f.prerequisiteId} onChange={(v) => setF((p) => ({ ...p, prerequisiteId: v }))} options={subjects.map((s) => ({ value: s.id, label: `${s.code} · ${s.name}` }))} placeholder="None" optional="None" />
              </Field>
            )}
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="sub-desc">Description (optional)</Label>
              <Textarea id="sub-desc" value={f.description} onChange={set("description")} />
            </div>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
            <Button onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

interface UsageInfo { usage: SubjectUsage; archiveBlocker: string | null; deleteBlocker: string | null }

const USAGE_LABELS: [keyof SubjectUsage, string][] = [
  ["activeOfferings", "active offerings"], ["allocations", "student allocations"], ["results", "results"], ["attendanceSessions", "attendance sessions"],
  ["facultyAssignments", "faculty assignments"], ["sectionPlans", "section lecture plans"], ["lectures", "lectures"], ["planVersions", "lecture plan versions"], ["requiredBy", "subjects requiring it"],
];

/** Archive / restore / delete with the subject's real usage shown before anything changes. */
export function SubjectLifecycleButtons({ subject, can, redirectTo }: { subject: Pick<SubjectRow, "id" | "code" | "isActive">; can: { archive: boolean; remove: boolean }; redirectTo?: string }) {
  const router = useRouter();
  const [action, setAction] = useState<"archive" | "restore" | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [info, setInfo] = useState<UsageInfo | null>(null);
  const [pending, setPending] = useState(false);

  const start = async (a: "archive" | "restore") => {
    setAction(a); setInfo(null);
    if (a === "restore") return;
    try { setInfo(await apiRequest<UsageInfo>(`/api/v1/subjects/${subject.id}/usage`, "GET")); }
    catch (e) { toast.error(errorOf(e, "Could not load where this subject is used.")); setAction(null); }
  };

  const confirm = async () => {
    if (!action) return;
    setPending(true);
    try {
      await apiRequest(`/api/v1/subjects/${subject.id}/${action}`, "POST");
      toast.success(action === "archive" ? "Subject archived" : "Subject restored");
      setAction(null);
      router.refresh();
    } catch (e) { toast.error(errorOf(e, "The change could not be saved.")); setAction(null); }
    finally { setPending(false); }
  };

  const blocker = action === "archive" ? info?.archiveBlocker : null;
  const used = info ? USAGE_LABELS.filter(([k]) => info.usage[k] > 0).map(([k, l]) => `${info.usage[k]} ${l}`) : [];
  return (
    <>
      {subject.isActive && can.archive && <Button size="sm" variant="outline" onClick={() => start("archive")}><Archive /> Archive</Button>}
      {!subject.isActive && can.archive && <Button size="sm" variant="outline" onClick={() => start("restore")}><ArchiveRestore /> Restore</Button>}
      {can.remove && <Button size="sm" variant="outline" onClick={() => setDeleting(true)}><Trash2 /> Delete</Button>}
      <ConfirmDialog
        open={!!action && (action === "restore" || !!info)}
        onOpenChange={(o) => !o && setAction(null)}
        pending={pending}
        destructive={action === "archive"}
        title={action === "archive" ? `Archive ${subject.code}?` : `Restore ${subject.code}?`}
        description={
          action === "restore" ? "The subject becomes selectable again. Its offerings stay archived until re-activated." : (
            <span className="block space-y-2">
              <span className="block">Archived subjects keep all history but can no longer be chosen for new offerings, allocations or plans.</span>
              <span className="block">{used.length ? `Currently used by ${used.join(", ")}.` : "Nothing currently uses this subject."}</span>
              {blocker && <span role="alert" className="block font-medium text-destructive">{blocker}</span>}
            </span>
          )
        }
        confirmLabel={blocker ? "Not allowed" : action === "archive" ? "Archive" : "Restore"}
        onConfirm={() => { if (!blocker) void confirm(); }}
      />
      {deleting && (
        <DeleteImpactDialog
          open
          onOpenChange={(o) => !o && setDeleting(false)}
          target={{ type: "subject", id: subject.id, kindLabel: "Subject", name: subject.code }}
          deleteUrl={`/api/v1/subjects/${subject.id}`}
          onDeleted={() => { if (redirectTo) router.push(redirectTo); else router.refresh(); }}
        />
      )}
    </>
  );
}

/** Add an offering for a subject (the academic contexts it applies to). */
export function OfferingFormDialog({ subjectId, subjectOptions, options, trigger }: { subjectId?: string; subjectOptions?: { id: string; code: string; name: string }[]; options: StructureOptions; trigger: React.ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [f, setF] = useState({ subjectId: subjectId ?? "", departmentId: "", programId: "", admissionYear: "", sectionId: "", semester: "1", academicYear: "" });
  const programs = options.programs.filter((p) => p.departmentId === f.departmentId);
  const programSections = options.sections.filter((s) => s.programId === f.programId);
  const years = [...new Set(programSections.map((s) => s.admissionYear))].sort((a, b) => b - a);
  const sections = programSections.filter((s) => String(s.admissionYear) === f.admissionYear);

  const save = async () => {
    if (!f.subjectId) { setError("Select a subject."); return; }
    setBusy(true); setError(null);
    try {
      await apiRequest(`/api/v1/subjects/${f.subjectId}/offerings`, "POST", { departmentId: f.departmentId, programId: f.programId, admissionYear: f.admissionYear, sectionId: f.sectionId, semester: f.semester, academicYear: f.academicYear });
      toast.success("Offering saved");
      setOpen(false);
      router.refresh();
    } catch (e) { setError(errorOf(e, "The offering could not be saved.")); }
    finally { setBusy(false); }
  };

  return (
    <>
      <span onClick={() => { setError(null); setOpen(true); }}>{trigger}</span>
      <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New offering</DialogTitle>
            <DialogDescription>An offering says where a subject is taught. Leave program, admission year and section empty to apply to all of them.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            {!subjectId && subjectOptions && (
              <div className="sm:col-span-2"><Field id="off-subject" label="Subject"><Choice id="off-subject" value={f.subjectId} onChange={(v) => setF((p) => ({ ...p, subjectId: v }))} options={subjectOptions.map((s) => ({ value: s.id, label: `${s.code} · ${s.name}` }))} placeholder="Select subject" /></Field></div>
            )}
            <Field id="off-dept" label="Department"><Choice id="off-dept" value={f.departmentId} onChange={(v) => setF((p) => ({ ...p, departmentId: v, programId: "", admissionYear: "", sectionId: "" }))} options={options.departments.map((d) => ({ value: d.id, label: d.name }))} placeholder="Select department" /></Field>
            <Field id="off-sem" label="Semester"><Input id="off-sem" inputMode="numeric" value={f.semester} onChange={(e) => setF((p) => ({ ...p, semester: e.target.value }))} /></Field>
            <Field id="off-prog" label="Program (optional)"><Choice id="off-prog" value={f.programId} onChange={(v) => setF((p) => ({ ...p, programId: v, admissionYear: "", sectionId: "" }))} options={programs.map((p) => ({ value: p.id, label: p.name }))} placeholder="All programs" optional="All programs" /></Field>
            <Field id="off-year-adm" label="Admission year (optional)"><Choice id="off-year-adm" value={f.admissionYear} onChange={(v) => setF((p) => ({ ...p, admissionYear: v, sectionId: "" }))} options={years.map((y) => ({ value: String(y), label: String(y) }))} placeholder="All admission years" optional="All admission years" /></Field>
            <Field id="off-sec" label="Section (optional)"><Choice id="off-sec" value={f.sectionId} onChange={(v) => setF((p) => ({ ...p, sectionId: v }))} options={sections.map((d) => ({ value: d.id, label: `Section ${d.name}` }))} placeholder="All sections" optional="All sections" /></Field>
            <Field id="off-year" label="Academic year (optional)"><Input id="off-year" placeholder="2025-26" value={f.academicYear} onChange={(e) => setF((p) => ({ ...p, academicYear: e.target.value }))} /></Field>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
            <Button onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Archive or remove an offering row. */
export function OfferingRowActions({ offering }: { offering: Pick<OfferingRow, "id" | "status" | "subjectCode"> }) {
  const router = useRouter();
  const [action, setAction] = useState<"archive" | "remove" | null>(null);
  const [pending, setPending] = useState(false);
  const run = async () => {
    if (!action) return;
    setPending(true);
    try {
      await apiRequest(`/api/v1/subjects/offerings/${offering.id}`, action === "archive" ? "PATCH" : "DELETE");
      toast.success(action === "archive" ? "Offering archived" : "Offering removed");
      router.refresh();
    } catch (e) { toast.error(errorOf(e, "The change could not be saved.")); }
    finally { setPending(false); setAction(null); }
  };
  return (
    <>
      {offering.status === "ACTIVE" ? (
        <Button size="icon-sm" variant="ghost" aria-label={`Archive offering of ${offering.subjectCode}`} onClick={() => setAction("archive")}><Archive /></Button>
      ) : (
        <Button size="icon-sm" variant="ghost" aria-label={`Remove offering of ${offering.subjectCode}`} onClick={() => setAction("remove")}><Trash2 /></Button>
      )}
      <ConfirmDialog
        open={!!action} onOpenChange={(o) => !o && setAction(null)} pending={pending} destructive
        title={action === "remove" ? "Remove offering?" : "Archive offering?"}
        description={action === "remove" ? "The archived offering is deleted permanently." : "The subject stops being offered in this context. Existing records are kept; you can add the offering again later."}
        confirmLabel={action === "remove" ? "Remove" : "Archive"} onConfirm={run}
      />
    </>
  );
}

export const NewSubjectButton = () => <Button><Plus /> New subject</Button>;
export const EditIconButton = ({ code }: { code: string }) => <Button size="icon-sm" variant="ghost" aria-label={`Edit ${code}`}><Pencil /></Button>;
