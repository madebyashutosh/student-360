"use client";

import { CalendarCheck, Loader2, MoreHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { DatePicker } from "@/components/shared/date-picker";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest } from "@/lib/api/client";
import { timeRange, type LectureView } from "@/modules/academic-operations/shared";
import type { LectureSubtopicOption } from "@/modules/academic-operations/teaching-calc";
import { ExtraTag, LectureStatusBadge, Section, TypeTag, apiMessage, dateToIso, formatDay, isoToDate } from "./ops-ui";

const base = "/api/v1/academic-operations";

type Action = { kind: "complete" | "status" | "issue"; lecture: LectureView };

export function MyLecturesManager({ lectures, today }: { lectures: LectureView[]; today: string }) {
  const router = useRouter();
  const [action, setAction] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const [actualDate, setActualDate] = useState("");
  const [actualTopic, setActualTopic] = useState("");
  const [remarks, setRemarks] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [text, setText] = useState("");
  const [options, setOptions] = useState<LectureSubtopicOption | null>(null);
  const [none, setNone] = useState(false);
  const [search, setSearch] = useState("");
  // Subtopic id -> whether the whole subtopic was covered (false: one session of a multi-session subtopic).
  const [picked, setPicked] = useState<Map<string, boolean>>(new Map());

  const completingId = action?.kind === "complete" ? action.lecture.id : null;
  useEffect(() => {
    if (!completingId) return;
    let live = true;
    apiRequest<LectureSubtopicOption | null>(`${base}/lectures/${completingId}/teaching-subtopics`, "GET").then((o) => live && setOptions(o)).catch(() => live && setOptions(null));
    return () => { live = false; };
  }, [completingId]);

  const all = options?.topics.flatMap((t) => t.subtopics.map((s) => ({ ...s, topic: t.name, module: t.moduleTitle }))) ?? [];
  const planned = all.filter((s) => options?.plannedSubtopicIds.includes(s.id));
  const others = all.filter((s) => !options?.plannedSubtopicIds.includes(s.id) && `${s.topic} ${s.name}`.toLowerCase().includes(search.trim().toLowerCase()));
  const toggle = (id: string, on: boolean) => setPicked((p) => { const n = new Map(p); if (on) n.set(id, true); else n.delete(id); return n; });

  function open(next: Action) {
    const l = next.lecture;
    setAction(next);
    setActualDate(l.date > today ? today : l.date);
    setActualTopic(l.topic ?? "");
    setRemarks("");
    setConfirmed(false);
    setOptions(null);
    setNone(false);
    setSearch("");
    setPicked(new Map());
    setText(next.kind === "issue" ? (l.issueReport ?? "") : "");
  }
  const close = () => !busy && setAction(null);

  async function submit() {
    if (!action) return;
    const id = action.lecture.id;
    setBusy(true);
    try {
      if (action.kind === "complete") {
        await apiRequest(`${base}/lectures/${id}/complete`, "POST", {
          actualDate, remarks, facultyConfirmed: true,
          ...(options ? (none ? { noSyllabusTopic: true } : { taughtSubtopics: [...picked].map(([id, complete]) => ({ id, complete })) }) : { actualTopic }),
        });
        toast.success("Lecture marked as completed");
      } else if (action.kind === "status") {
        await apiRequest(`${base}/lectures/${id}/status`, "POST", { status: action.lecture.status === "NOT_CONDUCTED" ? "SCHEDULED" : "NOT_CONDUCTED", reason: text });
        toast.success("Status updated");
      } else {
        await apiRequest(`${base}/lectures/${id}/issue`, "POST", { note: text });
        toast.success("Issue reported");
      }
      setAction(null);
      router.refresh();
    } catch (err) {
      toast.error(apiMessage(err, "The update could not be saved"));
    } finally {
      setBusy(false);
    }
  }

  const titles = { complete: "Mark as completed", status: action?.lecture.status === "NOT_CONDUCTED" ? "Restore to scheduled" : "Mark as not conducted", issue: "Report an issue" } as const;
  const topicOk = !options ? actualTopic.trim().length >= 2 : none || picked.size > 0;
  const canSubmit = action?.kind === "complete" ? !!actualDate && confirmed && topicOk : text.trim().length >= 3;

  return (
    <Section title={`My lectures (${lectures.length})`}>
      {lectures.length === 0 ? (
        <div className="p-4"><EmptyState icon={CalendarCheck} title="No lectures" description="Lectures assigned to you in this period will appear here." /></div>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Time</TableHead>
                <TableHead>Subject</TableHead>
                <TableHead>Section</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Issue</TableHead>
                <TableHead className="w-12 text-right"><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {lectures.map((l) => (
                <TableRow key={l.id}>
                  <TableCell className="whitespace-nowrap text-xs">{formatDay(l.date)}</TableCell>
                  <TableCell className="font-mono text-xs">{timeRange(l.startMinutes, l.endMinutes)}</TableCell>
                  <TableCell className="max-w-56 truncate"><span className="font-mono text-xs">{l.subjectCode}</span> <TypeTag type={l.type} /> {l.kind === "EXTRA" && <ExtraTag />} {l.topic}</TableCell>
                  <TableCell className="whitespace-nowrap">Section {l.sectionName} · {l.programLabel}</TableCell>
                  <TableCell><LectureStatusBadge status={l.status} /></TableCell>
                  <TableCell className="max-w-48 truncate text-muted-foreground" title={l.issueReport ?? undefined}>{l.issueReport ?? "—"}</TableCell>
                  <TableCell className="text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-xs" aria-label="Lecture actions"><MoreHorizontal /></Button></DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {l.status === "SCHEDULED" && l.date <= today && <DropdownMenuItem onSelect={() => open({ kind: "complete", lecture: l })}>Mark as completed</DropdownMenuItem>}
                        {(l.status === "SCHEDULED" || l.status === "NOT_CONDUCTED") && (
                          <DropdownMenuItem onSelect={() => open({ kind: "status", lecture: l })}>{l.status === "NOT_CONDUCTED" ? "Restore to scheduled" : "Mark as not conducted"}</DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onSelect={() => open({ kind: "issue", lecture: l })}>Report an issue</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={!!action} onOpenChange={(v) => !v && close()}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{action ? titles[action.kind] : ""}</DialogTitle>
            <DialogDescription>{action ? `${action.lecture.subjectCode} · ${action.lecture.sectionName} · ${formatDay(action.lecture.date)} ${timeRange(action.lecture.startMinutes, action.lecture.endMinutes)}` : ""}</DialogDescription>
          </DialogHeader>
          {action?.kind === "complete" ? (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="ml-date">Date conducted</Label>
                <DatePicker id="ml-date" className="w-full" value={actualDate ? isoToDate(actualDate) : undefined} onChange={(d) => setActualDate(d ? dateToIso(d) : "")} />
              </div>
              {options ? (
                <fieldset className="space-y-2 rounded-md border p-3">
                  <legend className="px-1 text-xs font-medium text-muted-foreground">Subtopics taught</legend>
                  <p className="text-xs text-muted-foreground">Tick what you actually taught. Nothing is marked automatically, and any subtopic can be taught in any order.</p>
                  {(() => {
                    const item = (s: (typeof all)[number], early: boolean) => (
                      <li key={s.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                        <Checkbox id={`st-${s.id}`} checked={picked.has(s.id)} disabled={s.done || none} onCheckedChange={(v) => toggle(s.id, v === true)} />
                        <label htmlFor={`st-${s.id}`} className={s.done ? "text-muted-foreground line-through" : undefined}>{s.name}</label>
                        <span className="text-xs text-muted-foreground">{s.topic}{early && s.plannedLecture ? ` · planned in lecture ${s.plannedLecture}` : ""}{s.done ? " · already taught" : s.partialSessions ? ` · ${s.partialSessions}/${s.expectedSessions} sessions` : ""}</span>
                        {picked.has(s.id) && s.expectedSessions > 1 && (
                          <Button type="button" size="xs" variant="outline" onClick={() => setPicked((p) => new Map(p).set(s.id, !p.get(s.id)))}>{picked.get(s.id) ? "Fully covered" : "Only part of it"}</Button>
                        )}
                      </li>
                    );
                    return (
                      <>
                        <div>
                          <p className="text-xs font-medium">{options.plannedLecture ? `Planned for lecture ${options.plannedLecture}` : "Planned for this lecture"}</p>
                          {planned.length ? <ul className="space-y-1 pl-1 pt-1" aria-label="Planned subtopics">{planned.map((s) => item(s, false))}</ul> : <p className="pl-1 text-xs text-muted-foreground">No subtopic is planned for this lecture.</p>}
                        </div>
                        <div className="space-y-1 border-t pt-2">
                          <Label htmlFor="ml-search" className="text-xs font-medium">Another subtopic from the syllabus</Label>
                          <Input id="ml-search" placeholder="Search subtopics or topics" value={search} onChange={(e) => setSearch(e.target.value)} disabled={none} />
                          <ul className="max-h-44 space-y-1 overflow-auto pl-1 pt-1" aria-label="Other subtopics">{others.slice(0, 60).map((s) => item(s, true))}</ul>
                          {others.length === 0 && <p className="text-xs text-muted-foreground">No matching subtopics.</p>}
                        </div>
                      </>
                    );
                  })()}
                  <label className="flex items-center gap-2 border-t pt-2 text-sm">
                    <Checkbox checked={none} onCheckedChange={(v) => { setNone(v === true); if (v === true) setPicked(new Map()); }} />
                    <span>No syllabus subtopic was covered (revision, test, doubt clearing)</span>
                  </label>
                </fieldset>
              ) : (
                <div className="space-y-1.5">
                  <Label htmlFor="ml-topic">Topic covered</Label>
                  <Input id="ml-topic" value={actualTopic} onChange={(e) => setActualTopic(e.target.value)} />
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="ml-remarks">Remarks (optional)</Label>
                <Textarea id="ml-remarks" rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
              </div>
              <div className="flex items-center gap-2">
                <Checkbox id="ml-confirm" checked={confirmed} onCheckedChange={(v) => setConfirmed(v === true)} />
                <Label htmlFor="ml-confirm" className="font-normal">I confirm this lecture was conducted</Label>
              </div>
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="ml-text">{action?.kind === "issue" ? "Describe the issue" : "Reason"}</Label>
              <Textarea id="ml-text" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder={action?.kind === "issue" ? "Visible to the department schedule managers" : "Recorded in the change history"} />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={close} disabled={busy}>Back</Button>
            <Button onClick={submit} disabled={busy || !canSubmit}>{busy && <Loader2 className="animate-spin" />} {action ? titles[action.kind] : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Section>
  );
}
