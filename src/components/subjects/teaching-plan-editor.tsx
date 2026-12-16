"use client";

import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Download, FolderPlus, Plus, Save, Trash2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { StatusBadge } from "@/components/shared/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ApiClientError, apiRequest, apiUpload } from "@/lib/api/client";
import {
  lectureGroups, publishIssues, treeTotals, validateTree,
  type TeachingIssue, type TeachingLectureType, type TeachingModuleDraft, type TeachingPlanTree, type TeachingSubtopicDraft, type TeachingTopicDraft, type TeachingTotals,
} from "@/modules/subjects/teaching-shared";

const errorOf = (e: unknown, fallback: string) => (e instanceof ApiClientError ? e.message : fallback);

function swap<T>(items: T[], i: number, d: -1 | 1) {
  const j = i + d;
  if (j < 0 || j >= items.length) return;
  [items[i], items[j]] = [items[j], items[i]];
}

export function TotalsStrip({ totals }: { totals: TeachingTotals }) {
  const cells: [string, number][] = [["Modules", totals.modules], ["Topics", totals.topics], ["Subtopics", totals.subtopics], ["Planned lectures", totals.lectures], ["Theory lectures", totals.theoryLectures], ["Practical lectures", totals.practicalLectures]];
  return (
    <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-6" aria-label="Plan totals">
      {cells.map(([k, v]) => <div key={k} className="bg-card px-3 py-2"><dt className="text-xs text-muted-foreground">{k}</dt><dd className="text-base font-semibold tabular-nums">{v}</dd></div>)}
    </dl>
  );
}

export function IssueList({ issues, title }: { issues: TeachingIssue[]; title?: string }) {
  if (!issues.length) return null;
  return (
    <Alert variant="destructive">
      <AlertTitle>{title ?? `${issues.length} ${issues.length === 1 ? "problem" : "problems"} to fix`}</AlertTitle>
      <AlertDescription>
        <ul className="mt-1 max-h-48 list-disc space-y-0.5 overflow-auto pl-4">
          {issues.map((i, n) => <li key={n}>{i.row ? <span className="font-medium">Row {i.row}: </span> : null}{i.path ? <span className="text-muted-foreground">{i.path} — </span> : null}{i.message}</li>)}
        </ul>
      </AlertDescription>
    </Alert>
  );
}

const typeBadge = (type: TeachingLectureType) => <StatusBadge status={type === "THEORY" ? "info" : "neutral"}>{type === "THEORY" ? "Theory" : "Practical"}</StatusBadge>;

/** Read-only review of a plan: the module → topic → subtopic hierarchy, or the same plan grouped by planned lecture. */
export function TeachingPlanTreeView({ tree }: { tree: TeachingPlanTree }) {
  const [mode, setMode] = useState<"hierarchy" | "lectures">("hierarchy");
  const groups = useMemo(() => lectureGroups(tree), [tree]);
  return (
    <div className="space-y-3 rounded-lg border bg-card p-4">
      <div className="flex gap-2" role="group" aria-label="Preview layout">
        <Button size="sm" variant={mode === "hierarchy" ? "secondary" : "ghost"} aria-pressed={mode === "hierarchy"} onClick={() => setMode("hierarchy")}>By module and topic</Button>
        <Button size="sm" variant={mode === "lectures" ? "secondary" : "ghost"} aria-pressed={mode === "lectures"} onClick={() => setMode("lectures")}>By planned lecture</Button>
      </div>
      {mode === "hierarchy" ? (
        <div className="space-y-3" aria-label="Teaching plan">
          {tree.modules.map((m, mi) => (
            <div key={mi} className="space-y-1">
              <h3 className="text-sm font-semibold">{m.title}</h3>
              {m.description && <p className="text-xs text-muted-foreground">{m.description}</p>}
              <ul className="space-y-2 border-l pl-3">
                {m.topics.map((t, ti) => (
                  <li key={ti} className="space-y-0.5">
                    <div className="flex flex-wrap items-baseline gap-2 text-sm"><span className="font-medium">{t.name}</span>{typeBadge(t.type)}{t.description && <span className="text-xs text-muted-foreground">· {t.description}</span>}</div>
                    <ul className="divide-y border-l pl-3">
                      {t.subtopics.map((s, si) => (
                        <li key={si} className="flex flex-wrap items-baseline gap-2 py-0.5 text-sm">
                          <span className="w-16 shrink-0 text-xs font-medium tabular-nums text-muted-foreground">Lecture {s.plannedLecture}</span>
                          <span>{s.name}</span>
                          {s.expectedSessions && s.expectedSessions > 1 ? <span className="text-xs text-muted-foreground">· {s.expectedSessions} sessions</span> : null}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : (
        <ol className="space-y-2" aria-label="Planned lectures">
          {groups.map((g) => (
            <li key={g.number} className="rounded-md border px-3 py-2">
              <div className="flex items-center gap-2 text-sm font-semibold">Lecture {g.number}{g.type && typeBadge(g.type)}</div>
              <ul className="mt-1 space-y-0.5 text-sm">
                {g.subtopics.map((f, i) => <li key={i}><span className="text-muted-foreground">{f.topic.name} › </span>{f.subtopic.name}</li>)}
              </ul>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** Excel upload: choose a file, review totals and every problem, then save as a draft. */
export function ImportTeachingPlanDialog({ subjectId, versionId, onImported, disabled }: { subjectId: string; versionId?: string; onImported?: () => void; disabled?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<{ tree: TeachingPlanTree; issues: TeachingIssue[]; totals: TeachingTotals } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true); setError(null); setPreview(null); setFileName(file.name);
    try {
      const form = new FormData();
      form.set("file", file);
      setPreview(await apiUpload(`/api/v1/subjects/${subjectId}/teaching-plan/preview`, form));
    } catch (e) { setError(errorOf(e, "The file could not be read.")); }
    finally { setBusy(false); }
  };

  const save = async () => {
    if (!preview) return;
    setBusy(true); setError(null);
    try {
      const v = await apiRequest<{ version: { id: string } }>(`/api/v1/subjects/${subjectId}/teaching-plan/import`, "POST", { versionId, fileName, tree: preview.tree });
      toast.success("Imported as a draft");
      setOpen(false);
      if (onImported) onImported();
      else router.push(`/subjects/${subjectId}?tab=plans&version=${v.version.id}`);
      router.refresh();
    } catch (e) { setError(errorOf(e, "The import could not be saved.")); }
    finally { setBusy(false); }
  };

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)} disabled={disabled} title={disabled ? "A draft already exists. Open it and import into it, or publish or discard it first." : undefined}><Upload /> Import Teaching Plan (Excel)</Button>
      <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
        <DialogContent className="max-h-[90vh] overflow-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Import teaching plan from Excel</DialogTitle>
            <DialogDescription>{versionId ? "The draft's current content is replaced." : "A new draft version is created."} Nothing is saved until the preview is free of problems and you confirm.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild size="sm" variant="outline"><a href="/api/v1/subjects/teaching-plan-template" download><Download /> Download template</a></Button>
            <Input type="file" accept=".xlsx" aria-label="Teaching plan file" className="max-w-xs" onChange={(e) => choose(e.target.files?.[0])} disabled={busy} />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {preview && (
            <div className="space-y-3">
              <TotalsStrip totals={preview.totals} />
              <IssueList issues={preview.issues} />
              {preview.issues.length === 0 && <TeachingPlanTreeView tree={preview.tree} />}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
            <Button onClick={save} disabled={busy || !preview || preview.issues.length > 0 || preview.totals.subtopics === 0}>{busy ? "Working…" : "Save as draft"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

interface EditorVersion { id: string; subjectId: string; title: string; effectiveAcademicYear: string | null; changeSummary: string | null }

const newSubtopic = (type: TeachingLectureType, plannedLecture: number): TeachingSubtopicDraft => ({ name: "", type, plannedLecture });
const newTopic = (plannedLecture: number): TeachingTopicDraft => ({ name: "", type: "THEORY", subtopics: [newSubtopic("THEORY", plannedLecture)] });
const maxLecture = (tree: TeachingPlanTree) => Math.max(0, ...tree.modules.flatMap((m) => m.topics.flatMap((t) => t.subtopics.map((s) => s.plannedLecture))));

/** Spreadsheet-like draft editor: one editable row per subtopic under its module and topic, with the planned lecture inline. */
export function TeachingPlanEditor({ version, initialTree, flatFallback }: { version: EditorVersion; initialTree: TeachingPlanTree; flatFallback?: boolean }) {
  const router = useRouter();
  const [tree, setTree] = useState(initialTree);
  const [title, setTitle] = useState(version.title);
  const [year, setYear] = useState(version.effectiveAcademicYear ?? "");
  const [summary, setSummary] = useState(version.changeSummary ?? "");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [openDetails, setOpenDetails] = useState<Set<string>>(new Set());
  const [previewing, setPreviewing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const totals = useMemo(() => treeTotals(tree), [tree]);
  const issues = useMemo(() => validateTree(tree), [tree]);
  const gaps = useMemo(() => publishIssues(tree), [tree]);
  const groups = useMemo(() => lectureGroups(tree), [tree]);

  const mutate = (fn: (t: TeachingPlanTree) => void) => setTree((t) => { const c = structuredClone(t); fn(c); return c; });
  const toggle = (set: Set<string>, setter: (s: Set<string>) => void, key: string) => { const n = new Set(set); if (!n.delete(key)) n.add(key); setter(n); };

  const save = async () => {
    setBusy(true); setError(null);
    try {
      await apiRequest(`/api/v1/subjects/lecture-plan-versions/${version.id}/teaching-plan`, "PUT", { title, effectiveAcademicYear: year, changeSummary: summary, tree });
      toast.success("Draft saved");
      router.refresh();
    } catch (e) { setError(errorOf(e, "The draft could not be saved.")); }
    finally { setBusy(false); }
  };

  /** Swaps the numbers of two planned lectures, so every subtopic stays attached to its lecture. */
  const moveLecture = (number: number, d: -1 | 1) => mutate((t) => {
    const other = number + d;
    for (const m of t.modules) for (const tp of m.topics) for (const s of tp.subtopics) {
      if (s.plannedLecture === number) s.plannedLecture = other;
      else if (s.plannedLecture === other) s.plannedLecture = number;
    }
  });

  const subtopicRow = (s: TeachingSubtopicDraft, mi: number, ti: number, si: number) => {
    const key = `s${mi}-${ti}-${si}`;
    const label = s.name || `subtopic ${si + 1}`;
    const edit = (patch: Partial<TeachingSubtopicDraft>) => mutate((t) => { Object.assign(t.modules[mi].topics[ti].subtopics[si], patch); });
    return (
      <div key={key} className="border-b last:border-b-0">
        <div className="grid grid-cols-[1fr_auto] items-center gap-2 py-1.5 pr-2 pl-12 lg:grid-cols-[minmax(12rem,1fr)_7rem_6rem_minmax(8rem,1fr)_auto]">
          <Input aria-label={`Name of ${label}`} placeholder="Subtopic" value={s.name} onChange={(e) => edit({ name: e.target.value })} />
          <Select value={s.type} onValueChange={(v) => edit({ type: v === "PRACTICAL" ? "PRACTICAL" : "THEORY" })}>
            <SelectTrigger className="w-28" aria-label={`Type of ${label}`}><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="THEORY">Theory</SelectItem><SelectItem value="PRACTICAL">Practical</SelectItem></SelectContent>
          </Select>
          <Input aria-label={`Planned lecture of ${label}`} type="number" min={1} className="w-24 tabular-nums" value={s.plannedLecture} onChange={(e) => edit({ plannedLecture: Math.max(0, Math.trunc(Number(e.target.value)) || 0) })} />
          <Input aria-label={`Description of ${label}`} placeholder="Description" value={s.description ?? ""} onChange={(e) => edit({ description: e.target.value || undefined })} className="col-span-2 lg:col-span-1" />
          <div className="flex gap-1">
            <Button size="icon-sm" variant="ghost" aria-label={`More details of ${label}`} aria-expanded={openDetails.has(key)} onClick={() => toggle(openDetails, setOpenDetails, key)}>{openDetails.has(key) ? <ChevronDown /> : <ChevronRight />}</Button>
            <Button size="icon-sm" variant="ghost" aria-label={`Move ${label} up`} disabled={si === 0} onClick={() => mutate((t) => swap(t.modules[mi].topics[ti].subtopics, si, -1))}><ArrowUp /></Button>
            <Button size="icon-sm" variant="ghost" aria-label={`Move ${label} down`} onClick={() => mutate((t) => swap(t.modules[mi].topics[ti].subtopics, si, 1))}><ArrowDown /></Button>
            <Button size="icon-sm" variant="ghost" aria-label={`Delete ${label}`} onClick={() => mutate((t) => { t.modules[mi].topics[ti].subtopics.splice(si, 1); })}><Trash2 /></Button>
          </div>
        </div>
        {openDetails.has(key) && (
          <div className="grid gap-2 bg-muted/30 py-2 pr-3 pl-12 sm:grid-cols-3">
            <div className="space-y-1"><Label htmlFor={`min-${key}`} className="text-xs">Estimated minutes</Label><Input id={`min-${key}`} type="number" min={1} value={s.estimatedMinutes ?? ""} onChange={(e) => edit({ estimatedMinutes: Number(e.target.value) > 0 ? Math.trunc(Number(e.target.value)) : undefined })} /></div>
            <div className="space-y-1"><Label htmlFor={`ses-${key}`} className="text-xs">Sessions needed</Label><Input id={`ses-${key}`} type="number" min={1} max={10} value={s.expectedSessions ?? 1} onChange={(e) => edit({ expectedSessions: Math.min(10, Math.max(1, Math.trunc(Number(e.target.value)) || 1)) })} /><p className="text-xs text-muted-foreground">Leave at 1 unless the subtopic needs several lectures.</p></div>
            <div className="space-y-1"><Label htmlFor={`ref-${key}`} className="text-xs">Learning outcome / reference</Label><Input id={`ref-${key}`} value={s.reference ?? ""} onChange={(e) => edit({ reference: e.target.value || undefined })} /></div>
          </div>
        )}
      </div>
    );
  };

  const topicBlock = (t: TeachingTopicDraft, mi: number, ti: number) => {
    const key = `t${mi}-${ti}`;
    const label = t.name || `topic ${ti + 1}`;
    const edit = (patch: Partial<TeachingTopicDraft>) => mutate((x) => { Object.assign(x.modules[mi].topics[ti], patch); });
    return (
      <div key={key}>
        <div className="flex items-center gap-2 border-b bg-muted/20 py-1.5 pr-2 pl-7">
          <Button size="icon-sm" variant="ghost" aria-label={`${collapsed.has(key) ? "Expand" : "Collapse"} ${label}`} aria-expanded={!collapsed.has(key)} onClick={() => toggle(collapsed, setCollapsed, key)}>{collapsed.has(key) ? <ChevronRight /> : <ChevronDown />}</Button>
          <Input aria-label={`Topic ${ti + 1} name`} placeholder="Topic name" value={t.name} onChange={(e) => edit({ name: e.target.value })} className="max-w-sm font-medium" />
          <span className="text-xs text-muted-foreground tabular-nums">{t.subtopics.length} {t.subtopics.length === 1 ? "subtopic" : "subtopics"}</span>
          <div className="ml-auto flex gap-1">
            <Button size="sm" variant="ghost" onClick={() => mutate((x) => { const topic = x.modules[mi].topics[ti]; topic.subtopics.push(newSubtopic(topic.type, topic.subtopics.at(-1)?.plannedLecture ?? Math.max(1, maxLecture(x)))); })}><Plus /> Subtopic</Button>
            <Button size="icon-sm" variant="ghost" aria-label={`Move ${label} up`} disabled={ti === 0} onClick={() => mutate((x) => swap(x.modules[mi].topics, ti, -1))}><ArrowUp /></Button>
            <Button size="icon-sm" variant="ghost" aria-label={`Move ${label} down`} onClick={() => mutate((x) => swap(x.modules[mi].topics, ti, 1))}><ArrowDown /></Button>
            <Button size="icon-sm" variant="ghost" aria-label={`Delete ${label}`} onClick={() => mutate((x) => { x.modules[mi].topics.splice(ti, 1); })}><Trash2 /></Button>
          </div>
        </div>
        {!collapsed.has(key) && t.subtopics.map((s, si) => subtopicRow(s, mi, ti, si))}
        {!collapsed.has(key) && t.subtopics.length === 0 && <p className="py-2 pl-12 text-xs text-muted-foreground">No subtopics yet.</p>}
      </div>
    );
  };

  const moduleBlock = (m: TeachingModuleDraft, mi: number) => {
    const key = `m${mi}`;
    const label = m.title || `module ${mi + 1}`;
    return (
      <div key={key} className="border-b last:border-b-0">
        <div className="flex items-center gap-2 border-b bg-muted/50 px-2 py-1.5">
          <Button size="icon-sm" variant="ghost" aria-label={`${collapsed.has(key) ? "Expand" : "Collapse"} ${label}`} aria-expanded={!collapsed.has(key)} onClick={() => toggle(collapsed, setCollapsed, key)}>{collapsed.has(key) ? <ChevronRight /> : <ChevronDown />}</Button>
          <Input aria-label={`Module ${mi + 1} title`} placeholder="Module title" value={m.title} onChange={(e) => mutate((t) => { t.modules[mi].title = e.target.value; })} className="max-w-md font-semibold" />
          <div className="ml-auto flex gap-1">
            <Button size="sm" variant="ghost" onClick={() => mutate((t) => { t.modules[mi].topics.push(newTopic(Math.max(1, maxLecture(t)))); })}><FolderPlus /> Topic</Button>
            <Button size="icon-sm" variant="ghost" aria-label={`Move ${label} up`} disabled={mi === 0} onClick={() => mutate((t) => swap(t.modules, mi, -1))}><ArrowUp /></Button>
            <Button size="icon-sm" variant="ghost" aria-label={`Move ${label} down`} onClick={() => mutate((t) => swap(t.modules, mi, 1))}><ArrowDown /></Button>
            <Button size="icon-sm" variant="ghost" aria-label={`Delete ${label}`} onClick={() => mutate((t) => { t.modules.splice(mi, 1); })}><Trash2 /></Button>
          </div>
        </div>
        {!collapsed.has(key) && m.topics.map((t, ti) => topicBlock(t, mi, ti))}
      </div>
    );
  };

  const allKeys = tree.modules.flatMap((m, mi) => [`m${mi}`, ...m.topics.map((_, ti) => `t${mi}-${ti}`)]);

  return (
    <section className="space-y-3 rounded-lg border bg-card p-4" aria-label="Edit teaching plan">
      {flatFallback && <Alert variant="info"><AlertDescription>This version was created from a flat list of lectures. Each lecture is shown as a subtopic; saving converts it to a structured plan.</AlertDescription></Alert>}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="tp-title">Title</Label><Input id="tp-title" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        <div className="space-y-1.5"><Label htmlFor="tp-year">Effective academic year</Label><Input id="tp-year" placeholder="2025-26" value={year} onChange={(e) => setYear(e.target.value)} /></div>
        <div className="space-y-1.5 sm:col-span-3"><Label htmlFor="tp-summary">Change summary</Label><Textarea id="tp-summary" rows={2} value={summary} onChange={(e) => setSummary(e.target.value)} /></div>
      </div>
      <TotalsStrip totals={totals} />
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => mutate((t) => { t.modules.push({ title: "", topics: [newTopic(Math.max(1, maxLecture(t)))] }); })}><Plus /> Add module</Button>
        <Button size="sm" variant="ghost" onClick={() => setCollapsed(new Set(allKeys))}>Collapse all</Button>
        <Button size="sm" variant="ghost" onClick={() => setCollapsed(new Set())}>Expand all</Button>
        <Button size="sm" variant="outline" className="ml-auto" onClick={() => setPreviewing((p) => !p)}>{previewing ? "Back to editor" : "Preview plan"}</Button>
        <ImportTeachingPlanDialog subjectId={version.subjectId} versionId={version.id} />
      </div>
      {previewing ? <TeachingPlanTreeView tree={tree} /> : (
        <>
          <div className="overflow-x-auto rounded-lg border">
            <div className="min-w-[48rem]">
              <div className="hidden grid-cols-[minmax(12rem,1fr)_7rem_6rem_minmax(8rem,1fr)_auto] gap-2 border-b bg-muted/60 py-1.5 pr-2 pl-12 text-xs font-medium text-muted-foreground lg:grid"><span>Subtopic</span><span>Type</span><span>Planned lecture</span><span>Description</span><span className="w-[9.5rem]" /></div>
              {tree.modules.length === 0 && <p className="p-4 text-sm text-muted-foreground">Nothing here yet. Add a module, or import an Excel file.</p>}
              {tree.modules.map(moduleBlock)}
            </div>
          </div>
          {groups.length > 0 && (
            <details className="rounded-lg border">
              <summary className="cursor-pointer px-3 py-2 text-sm font-medium">Planned lectures ({groups.length}) — reorder lectures</summary>
              <ol className="divide-y border-t">
                {groups.map((g, i) => (
                  <li key={g.number} className="flex items-start gap-2 px-3 py-1.5 text-sm">
                    <span className="w-20 shrink-0 font-medium tabular-nums">Lecture {g.number}</span>
                    {g.type && typeBadge(g.type)}
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">{g.subtopics.map((f) => f.subtopic.name || "(unnamed)").join(", ")}</span>
                    <Button size="icon-sm" variant="ghost" aria-label={`Move lecture ${g.number} earlier`} disabled={i === 0} onClick={() => moveLecture(g.number, -1)}><ArrowUp /></Button>
                    <Button size="icon-sm" variant="ghost" aria-label={`Move lecture ${g.number} later`} disabled={i === groups.length - 1} onClick={() => moveLecture(g.number, 1)}><ArrowDown /></Button>
                  </li>
                ))}
              </ol>
            </details>
          )}
        </>
      )}
      <IssueList issues={issues} />
      <IssueList issues={issues.length ? [] : gaps} title="Fix before publishing (the draft can still be saved)" />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex justify-end"><Button onClick={save} disabled={busy}><Save /> {busy ? "Saving…" : "Save draft"}</Button></div>
    </section>
  );
}
