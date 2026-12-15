"use client";

import { DeleteImpactDialog } from "@/components/shared/delete-impact-dialog";
import { Archive, ArrowDown, ArrowUp, FilePlus2, Plus, Send, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import type { VersionDetail, VersionRow, VersionTopic } from "@/modules/subjects/shared";

const errorOf = (e: unknown, fallback: string) => (e instanceof ApiClientError ? e.message : fallback);

/** Start a new draft: blank, or a revision copied from an existing version. */
export function NewVersionButton({ subjectId, basedOn, label, disabled }: { subjectId: string; basedOn?: VersionRow; label?: string; disabled?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const create = async () => {
    setBusy(true);
    try {
      const v = await apiRequest<VersionDetail>(`/api/v1/subjects/${subjectId}/lecture-plan-versions`, "POST", basedOn ? { basedOnVersionId: basedOn.id } : {});
      toast.success(`Draft version ${v.version} created`);
      router.push(`/subjects/${subjectId}?tab=plans&version=${v.id}`);
    } catch (e) { toast.error(errorOf(e, "Could not create the version.")); }
    finally { setBusy(false); }
  };
  return (
    <Button size="sm" variant={basedOn ? "outline" : "default"} onClick={create} disabled={busy || disabled}>
      <FilePlus2 /> {label ?? (basedOn ? `Revise v${basedOn.version}` : "New version")}
    </Button>
  );
}

/** Publish, archive or discard a version. Published content is never edited, only superseded. */
export function VersionLifecycle({ version, can }: { version: Pick<VersionRow, "id" | "subjectId" | "status" | "version" | "changeSummary">; can: { publish: boolean; archive: boolean } }) {
  const router = useRouter();
  const [action, setAction] = useState<"publish" | "archive" | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const [summary, setSummary] = useState(version.changeSummary ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    if (!action) return;
    setPending(true); setError(null);
    try {
      const base = `/api/v1/subjects/lecture-plan-versions/${version.id}`;
      if (action === "publish") await apiRequest(`${base}/publish`, "POST", { changeSummary: summary });
      else await apiRequest(`${base}/archive`, "POST");
      toast.success(action === "publish" ? `Version ${version.version} published` : "Version archived");
      setAction(null);
      router.refresh();
    } catch (e) { setError(errorOf(e, "The change could not be saved.")); }
    finally { setPending(false); }
  };

  return (
    <>
      {version.status === "DRAFT" && can.publish && <Button size="sm" onClick={() => setAction("publish")}><Send /> Publish</Button>}
      {version.status === "DRAFT" && can.publish && <Button size="sm" variant="outline" onClick={() => setDiscarding(true)}><Trash2 /> Discard draft</Button>}
      {version.status === "PUBLISHED" && can.archive && <Button size="sm" variant="outline" onClick={() => setAction("archive")}><Archive /> Archive</Button>}
      <Dialog open={action === "publish"} onOpenChange={(o) => !pending && !o && setAction(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Publish version {version.version}?</DialogTitle>
            <DialogDescription>The published content becomes read-only and replaces the current published version, which is archived. Later changes need a new version.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="pub-summary">What changed</Label>
            <Textarea id="pub-summary" value={summary} onChange={(e) => setSummary(e.target.value)} />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setAction(null)} disabled={pending}>Cancel</Button>
            <Button onClick={run} disabled={pending}>{pending ? "Publishing…" : "Publish"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={action === "archive"} onOpenChange={(o) => !o && setAction(null)} pending={pending} destructive
        title="Archive this published version?"
        description="The subject will have no published plan until another version is published. Section plans already created keep their copy."
        confirmLabel="Archive" onConfirm={run}
      />
      {discarding && (
        <DeleteImpactDialog
          open
          onOpenChange={(o) => !o && setDiscarding(false)}
          target={{ type: "lecture_plan_version", id: version.id, kindLabel: "Draft", name: `version ${version.version}` }}
          deleteUrl={`/api/v1/subjects/lecture-plan-versions/${version.id}`}
          successMessage="Draft discarded"
          simpleDescription="The draft is deleted. Published versions are not affected."
          onDeleted={() => router.push(`/subjects/${version.subjectId}?tab=plans`)}
        />
      )}
    </>
  );
}

/** Draft editor: details and an ordered topic list. Only rendered for drafts. */
export function DraftEditor({ version }: { version: VersionDetail }) {
  const router = useRouter();
  const [title, setTitle] = useState(version.title);
  const [year, setYear] = useState(version.effectiveAcademicYear ?? "");
  const [summary, setSummary] = useState(version.changeSummary ?? "");
  const [topics, setTopics] = useState<VersionTopic[]>(version.topics);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const edit = (i: number, patch: Partial<VersionTopic>) => setTopics((t) => t.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const move = (i: number, d: -1 | 1) => setTopics((t) => {
    const j = i + d;
    if (j < 0 || j >= t.length) return t;
    const next = [...t];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });

  const save = async () => {
    setBusy(true); setError(null);
    try {
      await apiRequest(`/api/v1/subjects/lecture-plan-versions/${version.id}`, "PATCH", {
        title, effectiveAcademicYear: year, changeSummary: summary,
        topics: topics.map((t) => ({ type: t.type, topic: t.topic, durationMinutes: t.durationMinutes ?? "" })),
      });
      toast.success("Draft saved");
      router.refresh();
    } catch (e) { setError(errorOf(e, "The draft could not be saved.")); }
    finally { setBusy(false); }
  };

  return (
    <section className="space-y-3 rounded-lg border bg-card p-4" aria-label="Edit draft">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="v-title">Title</Label><Input id="v-title" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        <div className="space-y-1.5"><Label htmlFor="v-year">Effective academic year</Label><Input id="v-year" placeholder="2025-26" value={year} onChange={(e) => setYear(e.target.value)} /></div>
        <div className="space-y-1.5 sm:col-span-3"><Label htmlFor="v-summary">Change summary</Label><Textarea id="v-summary" value={summary} onChange={(e) => setSummary(e.target.value)} /></div>
      </div>
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">Topics <span className="font-normal text-muted-foreground">({topics.length})</span></h3>
          <Button size="sm" variant="outline" onClick={() => setTopics((t) => [...t, { sequence: t.length + 1, type: "THEORY", topic: "", durationMinutes: null }])}><Plus /> Add topic</Button>
        </div>
        {topics.length === 0 && <p className="text-sm text-muted-foreground">No topics yet. A version needs at least one topic before it can be published.</p>}
        {topics.map((t, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <span className="w-6 text-xs tabular-nums text-muted-foreground">{i + 1}</span>
            <Select value={t.type} onValueChange={(v) => edit(i, { type: v === "PRACTICAL" ? "PRACTICAL" : "THEORY" })}>
              <SelectTrigger className="w-32" aria-label={`Type of topic ${i + 1}`}><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="THEORY">Theory</SelectItem><SelectItem value="PRACTICAL">Practical</SelectItem></SelectContent>
            </Select>
            <Input aria-label={`Topic ${i + 1}`} value={t.topic} onChange={(e) => edit(i, { topic: e.target.value })} className="min-w-48 flex-1" />
            <Input aria-label={`Minutes for topic ${i + 1}`} className="w-24" inputMode="numeric" placeholder="min" value={t.durationMinutes ?? ""} onChange={(e) => edit(i, { durationMinutes: e.target.value ? Number(e.target.value) : null })} />
            <div className="flex gap-1">
              <Button size="icon-sm" variant="ghost" aria-label={`Move topic ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp /></Button>
              <Button size="icon-sm" variant="ghost" aria-label={`Move topic ${i + 1} down`} disabled={i === topics.length - 1} onClick={() => move(i, 1)}><ArrowDown /></Button>
              <Button size="icon-sm" variant="ghost" aria-label={`Remove topic ${i + 1}`} onClick={() => setTopics((x) => x.filter((_, j) => j !== i))}><Trash2 /></Button>
            </div>
          </div>
        ))}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex justify-end"><Button onClick={save} disabled={busy}>{busy ? "Saving…" : "Save draft"}</Button></div>
    </section>
  );
}
