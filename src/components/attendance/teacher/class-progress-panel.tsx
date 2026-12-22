"use client";

import { format } from "date-fns";
import { ChevronDown, History, Loader2, Plus, Save, Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/shared/date-picker";
import { StatusBadge } from "@/components/shared/status-badge";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import type { ClassProgressTopic, ClassProgressView, SubtopicStanding, TopicStanding } from "@/modules/academic-operations";

type Pick = "COMPLETE" | "PARTIAL";
const toDate = (iso: string) => new Date(`${iso}T00:00:00`);

const TOPIC_BADGE: Record<TopicStanding, { status: "success" | "pending" | "neutral"; label: string }> = {
  COMPLETED: { status: "success", label: "Completed" },
  PARTIAL: { status: "pending", label: "Partly covered" },
  NOT_STARTED: { status: "neutral", label: "Not started" },
};

function initialPicks(topics: ClassProgressTopic[]): Record<string, Pick> {
  const out: Record<string, Pick> = {};
  for (const t of topics) for (const s of t.subtopics) if (s.standing === "COMPLETED_HERE") out[s.id] = "COMPLETE";
  for (const t of topics) for (const s of t.subtopics) if (s.standing === "PARTIAL_HERE") out[s.id] = "PARTIAL";
  return out;
}

const LOCKED_ELSEWHERE: SubtopicStanding[] = ["DONE_EARLIER"];

/**
 * What was actually taught in one class. The syllabus is shown for convenience (subtopics planned for this class come
 * first) but never limits the record: any subtopic can be ticked and topics outside the syllabus can be added.
 */
export function ClassProgressPanel({ lectureId, view }: { lectureId: string; view: ClassProgressView }) {
  const router = useRouter();
  const [picks, setPicks] = useState(() => initialPicks(view.topics));
  const [extras, setExtras] = useState(() => view.extras.map((e) => ({ topicName: e.topicName, subtopicName: e.subtopicName ?? "" })));
  const [date, setDate] = useState(view.actualDate);
  const [note, setNote] = useState(view.note ?? "");
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(!view.topics.some((t) => t.plannedHere));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editable = view.canEdit;

  const topics = useMemo(() => {
    const q = query.trim().toLowerCase();
    return view.topics
      .filter((t) => (q ? t.name.toLowerCase().includes(q) || t.subtopics.some((s) => s.name.toLowerCase().includes(q)) : showAll || t.plannedHere || t.subtopics.some((s) => picks[s.id])))
      .sort((a, b) => Number(b.plannedHere) - Number(a.plannedHere));
  }, [view.topics, query, showAll, picks]);

  const count = Object.keys(picks).length;
  const toggle = (id: string, on: boolean) =>
    setPicks((p) => {
      const next = { ...p };
      if (on) next[id] = "COMPLETE";
      else delete next[id];
      return next;
    });

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`/api/v1/attendance/lectures/${lectureId}/progress`, "PUT", {
        actualDate: date,
        note: note.trim() || undefined,
        subtopics: Object.entries(picks).map(([id, p]) => ({ id, complete: p === "COMPLETE" })),
        extras: extras.filter((e) => e.topicName.trim()).map((e) => ({ topicName: e.topicName, subtopicName: e.subtopicName.trim() || undefined })),
      });
      toast.success("Class progress saved.");
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not save. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="class-progress-title" className="space-y-4 rounded-lg border bg-card">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
        <div>
          <h2 id="class-progress-title" className="text-base font-semibold">Class progress</h2>
          <p className="text-sm text-muted-foreground">Record what you actually taught. The syllabus is a guide, not a limit.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground" aria-label="Legend">
          <StatusBadge status="info">Planned for this class</StatusBadge>
          <StatusBadge status="success">Completed</StatusBadge>
          <StatusBadge status="pending">Partly covered</StatusBadge>
        </div>
      </header>
      <div className="space-y-5 px-4 pb-4">
        {!editable && view.lockedReason && <Alert variant="info"><AlertTitle>Read only</AlertTitle><AlertDescription>{view.lockedReason}</AlertDescription></Alert>}
        {error && <Alert variant="destructive"><AlertTitle>Not saved</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}

        <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
          <div className="space-y-1.5">
            <label htmlFor="progress-date" className="text-sm font-medium">Date taught</label>
            <DatePicker id="progress-date" value={toDate(date)} disabled={!editable} onChange={(d) => d && setDate(format(d, "yyyy-MM-dd"))} />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="progress-note" className="text-sm font-medium">Class notes <span className="font-normal text-muted-foreground">(optional)</span></label>
            <Textarea id="progress-note" rows={2} maxLength={1000} value={note} disabled={!editable} onChange={(e) => setNote(e.target.value)} placeholder="Anything worth remembering about this class" />
          </div>
        </div>

        {view.hasSyllabus ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <h3 className="text-sm font-semibold">Syllabus topics <span className="font-normal text-muted-foreground">· {count} marked for this class</span></h3>
              <div className="relative ml-auto w-full sm:w-64">
                <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input aria-label="Search topics and subtopics" placeholder="Search any topic" value={query} onChange={(e) => setQuery(e.target.value)} className="h-9 pl-8" />
              </div>
              {!query && <Button type="button" variant="outline" size="sm" onClick={() => setShowAll((v) => !v)}>{showAll ? "Show planned only" : "Show whole syllabus"}</Button>}
            </div>
            {topics.length === 0 ? (
              <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">No topic matches. Use “Show whole syllabus”, or add a topic below.</p>
            ) : (
              <ul className="divide-y rounded-lg border">
                {topics.map((t) => (
                  <TopicRow key={t.id} topic={t} picks={picks} editable={editable} onToggle={toggle} onMode={(id, m) => setPicks((p) => ({ ...p, [id]: m }))} defaultOpen={t.plannedHere || !!query || t.subtopics.some((s) => picks[s.id] !== undefined)} />
                ))}
              </ul>
            )}
          </div>
        ) : (
          <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">This class has no syllabus attached. You can still record what you taught below.</p>
        )}

        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Additional topics <span className="font-normal text-muted-foreground">· taught but not in the syllabus</span></h3>
          {extras.map((e, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <StatusBadge status="info">Additional</StatusBadge>
              <Input aria-label="Topic" placeholder="Topic" maxLength={200} value={e.topicName} disabled={!editable} onChange={(ev) => setExtras((all) => all.map((x, j) => (j === i ? { ...x, topicName: ev.target.value } : x)))} className="h-9 min-w-40 flex-1" />
              <Input aria-label="Subtopic (optional)" placeholder="Subtopic (optional)" maxLength={200} value={e.subtopicName} disabled={!editable} onChange={(ev) => setExtras((all) => all.map((x, j) => (j === i ? { ...x, subtopicName: ev.target.value } : x)))} className="h-9 min-w-40 flex-1" />
              {editable && <Button type="button" variant="ghost" size="icon" aria-label="Remove additional topic" onClick={() => setExtras((all) => all.filter((_, j) => j !== i))}><X aria-hidden /></Button>}
            </div>
          ))}
          {editable && <Button type="button" variant="outline" size="sm" onClick={() => setExtras((all) => [...all, { topicName: "", subtopicName: "" }])}><Plus aria-hidden />Add a topic</Button>}
        </div>

        {editable && (
          <div className="flex items-center gap-3">
            <Button type="button" onClick={save} disabled={busy}>{busy ? <Loader2 aria-hidden className="animate-spin" /> : <Save aria-hidden />}{view.recorded ? "Save changes" : "Save class progress"}</Button>
            {view.recorded && <span className="text-xs text-muted-foreground">Every change is kept in the history below.</span>}
          </div>
        )}

        {view.history.length > 0 && (
          <Collapsible>
            <CollapsibleTrigger className="flex items-center gap-1.5 text-sm font-medium text-informational hover:underline"><History aria-hidden className="size-4" />Edit history ({view.history.length})<ChevronDown aria-hidden className="size-4" /></CollapsibleTrigger>
            <CollapsibleContent>
              <ul className="mt-2 space-y-1 text-sm">
                {view.history.map((h, i) => (
                  <li key={i} className="text-muted-foreground"><span className="tabular-nums">{format(new Date(h.at), "d MMM yyyy, HH:mm")}</span> · {h.by} · {h.summary}</li>
                ))}
              </ul>
            </CollapsibleContent>
          </Collapsible>
        )}
      </div>
    </section>
  );
}

function TopicRow({ topic, picks, editable, onToggle, onMode, defaultOpen }: { topic: ClassProgressTopic; picks: Record<string, Pick>; editable: boolean; onToggle: (id: string, on: boolean) => void; onMode: (id: string, m: Pick) => void; defaultOpen: boolean }) {
  const badge = TOPIC_BADGE[topic.standing];
  return (
    <li>
      <Collapsible defaultOpen={defaultOpen}>
        <CollapsibleTrigger className="flex w-full items-center gap-2 px-3 py-2.5 text-left hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring">
          <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{topic.name}{topic.moduleTitle && <span className="font-normal text-muted-foreground"> · {topic.moduleTitle}</span>}</span>
          {topic.plannedHere && <StatusBadge status="info">Planned</StatusBadge>}
          <StatusBadge status={badge.status}>{badge.label}</StatusBadge>
          <span className="w-10 text-right text-xs tabular-nums text-muted-foreground">{topic.completed}/{topic.total}</span>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <ul className="divide-y border-t bg-muted/20">
            {topic.subtopics.map((s) => {
              const earlier = LOCKED_ELSEWHERE.includes(s.standing);
              const picked = picks[s.id];
              return (
                <li key={s.id} className="flex flex-wrap items-center gap-3 py-2 pr-3 pl-9">
                  <Checkbox id={`sub-${s.id}`} checked={earlier ? true : picked !== undefined} disabled={!editable || earlier} onCheckedChange={(v) => onToggle(s.id, v === true)} />
                  <label htmlFor={`sub-${s.id}`} className="min-w-0 flex-1 text-sm">{s.name}</label>
                  {s.plannedHere && <StatusBadge status="info">Planned</StatusBadge>}
                  {earlier && <span className="text-xs text-muted-foreground">Completed {s.doneDate ? format(toDate(s.doneDate), "d MMM") : "earlier"}</span>}
                  {s.standing === "PARTIAL_EARLIER" && !picked && <StatusBadge status="pending">Partly covered earlier</StatusBadge>}
                  {picked && s.expectedSessions > 1 ? (
                    <Select value={picked} disabled={!editable} onValueChange={(v) => onMode(s.id, v === "PARTIAL" ? "PARTIAL" : "COMPLETE")}>
                      <SelectTrigger aria-label={`How much of ${s.name} was covered`} className="h-8 w-36"><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value="COMPLETE">Completed</SelectItem><SelectItem value="PARTIAL">Partly covered</SelectItem></SelectContent>
                    </Select>
                  ) : picked ? (
                    <StatusBadge status="success">Completed</StatusBadge>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </CollapsibleContent>
      </Collapsible>
    </li>
  );
}
