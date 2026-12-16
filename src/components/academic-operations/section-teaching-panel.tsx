"use client";

import { Check, Plus, Trash2, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { StatusBadge } from "@/components/shared/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest } from "@/lib/api/client";
import type { SectionSubtopicView, SectionTeachingView, SectionTopicView } from "@/modules/academic-operations/teaching-calc";
import { Section, apiMessage } from "./ops-ui";

const base = "/api/v1/academic-operations/plans";

/** The section's own copy of the teaching plan: subtopics with their planned lectures and progress, plus customization and corrections for managers. */
export function SectionTeachingPanel({ view, canManage }: { view: SectionTeachingView; canManage: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ name: "", type: "THEORY", moduleTitle: "" });
  const [newSub, setNewSub] = useState<{ topicId: string; name: string; lecture: string } | null>(null);
  const [voiding, setVoiding] = useState<{ recordId: string; label: string } | null>(null);
  const [reason, setReason] = useState("");
  const [lectures, setLectures] = useState<Record<string, string>>({});
  const [byLecture, setByLecture] = useState(false);

  const run = async (action: () => Promise<unknown>, success: string) => {
    setBusy(true);
    try {
      await action();
      toast.success(success);
      router.refresh();
      return true;
    } catch (err) {
      toast.error(apiMessage(err, "The change could not be saved"));
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (!view.structured) return null;
  const live = view.topics.filter((t) => !t.archived);
  const archived = view.topics.filter((t) => t.archived);
  const subtopicName = new Map(view.topics.flatMap((t) => t.subtopics.map((s) => [s.id, `${t.name} › ${s.name}`] as const)));

  const subtopicRow = (t: SectionTopicView, s: SectionSubtopicView) => {
    const current = String(s.plannedLecture ?? "");
    const value = lectures[s.id] ?? current;
    return (
      <li key={s.id} className="flex flex-wrap items-center gap-2 py-1 pl-4 text-sm">
        {s.done ? <Check className="size-4 text-success" aria-label="Taught" /> : <span className="size-4" aria-hidden />}
        <span className={s.done ? "min-w-0 flex-1 text-muted-foreground" : "min-w-0 flex-1"}>{s.name}</span>
        {s.expectedSessions > 1 && <span className="text-xs text-muted-foreground tabular-nums">{s.done ? "completed" : `${s.partialSessions}/${s.expectedSessions} sessions`}</span>}
        {s.done && <span className="text-xs text-muted-foreground">Taught {s.doneDate}{s.doneBy ? ` by ${s.doneBy}` : ""}{s.differentLecture ? ` in a different lecture${s.taughtInLectureDate ? ` (${s.taughtInLectureDate})` : ""}` : ""}</span>}
        {!s.archived && (
          <>
            <label className="flex items-center gap-1 text-xs text-muted-foreground">Lecture
              <Input aria-label={`Planned lecture of ${s.name}`} type="number" min={1} className="h-8 w-16 tabular-nums" value={value} disabled={!canManage || s.done || busy} onChange={(e) => setLectures((c) => ({ ...c, [s.id]: e.target.value }))} />
            </label>
            {canManage && !s.done && value !== current && <Button size="sm" variant="outline" disabled={busy || !(Number(value) >= 1)} onClick={() => run(() => apiRequest(`${base}/${view.planId}/teaching/subtopics/${s.id}`, "PATCH", { plannedLecture: Number(value) }), "Planned lecture changed")}>Move</Button>}
            {canManage && !s.done && <Button size="icon-sm" variant="ghost" aria-label={`Remove ${s.name}`} disabled={busy} onClick={() => run(() => apiRequest(`${base}/${view.planId}/teaching/subtopics/${s.id}`, "DELETE"), "Subtopic removed")}><Trash2 /></Button>}
            {s.done && canManage && s.recordId && <Button size="icon-sm" variant="ghost" aria-label={`Correct record for ${s.name}`} onClick={() => { setVoiding({ recordId: s.recordId!, label: s.name }); setReason(""); }}><Undo2 /></Button>}
          </>
        )}
        {s.archived && <StatusBadge status="neutral">Archived</StatusBadge>}
      </li>
    );
  };

  const row = (t: SectionTopicView) => {
    const subs = t.subtopics.filter((s) => !s.archived || t.archived);
    const done = t.subtopics.filter((s) => s.done).length;
    return (
      <div key={t.id} className="space-y-1 border-b px-4 py-2 last:border-b-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="min-w-0 flex-1 text-sm font-medium">{t.name} {t.moduleTitle && <span className="font-normal text-muted-foreground">{t.moduleTitle}</span>}</span>
          <StatusBadge status={t.type === "THEORY" ? "info" : "neutral"}>{t.type === "THEORY" ? "Theory" : "Practical"}</StatusBadge>
          <span className="text-xs tabular-nums text-muted-foreground">{done}/{t.subtopics.filter((s) => !s.archived).length} subtopics{done > 0 && done === t.subtopics.filter((s) => !s.archived).length ? " · topic complete" : ""}</span>
          {canManage && !t.archived && (
            <>
              <Button size="sm" variant="ghost" onClick={() => setNewSub({ topicId: t.id, name: "", lecture: String(Math.max(1, ...view.lectures.map((l) => l.number))) })}><Plus /> Subtopic</Button>
              <Button size="icon-sm" variant="ghost" aria-label={`Remove ${t.name}`} disabled={busy} onClick={() => run(() => apiRequest(`${base}/${view.planId}/teaching/topics/${t.id}`, "DELETE"), "Topic removed")}><Trash2 /></Button>
            </>
          )}
        </div>
        <ul className="divide-y border-l">{subs.map((s) => subtopicRow(t, s))}</ul>
        {newSub?.topicId === t.id && (
          <div className="flex flex-wrap items-end gap-2 pl-4">
            <div className="space-y-1"><Label htmlFor="ns-name" className="text-xs">New subtopic</Label><Input id="ns-name" value={newSub.name} onChange={(e) => setNewSub({ ...newSub, name: e.target.value })} className="w-64" /></div>
            <div className="space-y-1"><Label htmlFor="ns-lec" className="text-xs">Planned lecture</Label><Input id="ns-lec" type="number" min={1} value={newSub.lecture} onChange={(e) => setNewSub({ ...newSub, lecture: e.target.value })} className="w-24" /></div>
            <Button size="sm" disabled={busy || !newSub.name.trim() || !(Number(newSub.lecture) >= 1)} onClick={async () => { if (await run(() => apiRequest(`${base}/${view.planId}/teaching/topics/${t.id}/subtopics`, "POST", { name: newSub.name, plannedLecture: Number(newSub.lecture) }), "Subtopic added")) setNewSub(null); }}>Add</Button>
            <Button size="sm" variant="ghost" onClick={() => setNewSub(null)}>Cancel</Button>
          </div>
        )}
      </div>
    );
  };

  return (
    <Section
      title={`Teaching plan${view.sourceVersion ? ` · from master v${view.sourceVersion}` : ""}`}
      actions={canManage && <Button size="sm" variant="outline" onClick={() => setAdding(true)}><Plus /> Add topic</Button>}
    >
      <div className="space-y-2 p-0">
        <div className="flex flex-wrap items-center gap-4 border-b px-4 py-2 text-sm">
          <span>{view.totals.modules} modules</span><span>{view.totals.topics} topics</span><span>{view.totals.subtopics} subtopics</span><span>{view.totals.lectures} planned lectures</span>
          <span className="font-medium">{view.totals.completed}/{view.totals.subtopics} subtopics taught</span>
          <Button size="sm" variant="ghost" className="ml-auto" aria-pressed={byLecture} onClick={() => setByLecture((v) => !v)}>{byLecture ? "Show by topic" : "Show by planned lecture"}</Button>
        </div>
        {!view.reconciliation.ok && (
          <Alert variant="warning" className="mx-4 w-auto">
            <AlertDescription>
              <p className="font-medium">The teaching plan and this plan&apos;s lecture requirement disagree, so a timetable cannot be generated.</p>
              <ul className="list-disc pl-4">{view.reconciliation.messages.map((m) => <li key={m}>{m}</li>)}</ul>
            </AlertDescription>
          </Alert>
        )}
        <p className="px-4 text-xs text-muted-foreground">This is the section&apos;s own copy. Later versions of the master plan do not change it. A subtopic&apos;s planned lecture is where it is planned to be taught; faculty record where it was actually taught. Completed history is kept.</p>
        {byLecture ? (
          <ol className="space-y-1 px-4 pb-3" aria-label="Planned lectures">
            {view.lectures.map((l) => (
              <li key={l.id} className="rounded-md border px-3 py-1.5 text-sm">
                <div className="flex items-center gap-2 font-medium">Lecture {l.number}<StatusBadge status={l.type === "THEORY" ? "info" : "neutral"}>{l.type === "THEORY" ? "Theory" : "Practical"}</StatusBadge>{l.plannedDate && <span className="text-xs font-normal text-muted-foreground">planned {l.plannedDate}</span>}</div>
                <ul className="text-muted-foreground">{l.subtopicIds.map((id) => <li key={id}>{subtopicName.get(id)}</li>)}</ul>
              </li>
            ))}
          </ol>
        ) : (
          <div>{live.map(row)}</div>
        )}
        {archived.length > 0 && <div className="border-t"><p className="px-4 py-1.5 text-xs font-medium text-muted-foreground">Removed topics (kept for history)</p>{archived.map(row)}</div>}
      </div>

      <Dialog open={adding} onOpenChange={(o) => !busy && setAdding(o)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add a topic to this section</DialogTitle><DialogDescription>The topic starts empty; add its subtopics and assign each to a planned lecture.</DialogDescription></DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="st-name">Topic</Label><Input id="st-name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></div>
            <div className="space-y-1.5"><Label htmlFor="st-mod">Module (optional)</Label><Input id="st-mod" value={draft.moduleTitle} onChange={(e) => setDraft({ ...draft, moduleTitle: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Type</Label>
              <Select value={draft.type} onValueChange={(v) => setDraft({ ...draft, type: v })}>
                <SelectTrigger aria-label="Type"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="THEORY">Theory</SelectItem><SelectItem value="PRACTICAL">Practical</SelectItem></SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAdding(false)} disabled={busy}>Cancel</Button>
            <Button disabled={busy || draft.name.trim().length < 2} onClick={async () => { if (await run(() => apiRequest(`${base}/${view.planId}/teaching/topics`, "POST", { name: draft.name, type: draft.type, moduleTitle: draft.moduleTitle }), "Topic added")) setAdding(false); }}>Add topic</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!voiding} onOpenChange={(o) => !busy && !o && setVoiding(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Correct a progress record</DialogTitle><DialogDescription>“{voiding?.label}” is no longer counted as taught. The original record, who made it and your reason are kept in the audit history, and the subtopic can be recorded again by the faculty member.</DialogDescription></DialogHeader>
          <div className="space-y-1.5"><Label htmlFor="void-reason">Reason</Label><Textarea id="void-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} /></div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setVoiding(null)} disabled={busy}>Cancel</Button>
            <Button variant="destructive" disabled={busy || reason.trim().length < 3} onClick={async () => { if (voiding && await run(() => apiRequest(`/api/v1/academic-operations/teaching-progress/${voiding.recordId}/void`, "POST", { reason }), "Record corrected")) setVoiding(null); }}>Void record</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Section>
  );
}
