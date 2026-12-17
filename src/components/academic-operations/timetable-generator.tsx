"use client";

import { CalendarClock, ClipboardCheck, Loader2, MoreHorizontal, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DatePicker } from "@/components/shared/date-picker";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiRequest } from "@/lib/api/client";
import { formatDateTime } from "@/lib/utils";
import type { SubjectDistribution } from "@/modules/academic-operations/engine";
import { timeRange, type GenerationPreview, type PreviewEntry, type PublishPreview, type Readiness, type RoomView, type SlotView } from "@/modules/academic-operations/shared";
import { Section, StatGrid, TypeTag, apiMessage, dateToIso, formatDay, formatShort, isoToDate } from "./ops-ui";

const PREVIEW_ROWS = 150;
const ALL = "__all__";
const NO_ROOM = "__none__";
const base = "/api/v1/academic-operations/generation";

/** What a dry run of generation says: problems that stop it, notes that do not, and what would be placed or left over. */
function ReadinessPanel({ readiness }: { readiness: Readiness }) {
  const { totals } = readiness;
  return (
    <div className="space-y-3 rounded-lg border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold">Readiness · {readiness.calendarLabel}</h3>
        <StatusBadge status={readiness.ready ? "success" : "error"}>{readiness.ready ? "Ready to generate" : "Blocked"}</StatusBadge>
      </div>
      <StatGrid
        stats={[
          { label: "Assigned subjects", value: String(totals.assignedSubjects), hint: `${totals.plans} with a lecture plan` },
          { label: "Required lectures", value: String(totals.required), hint: `${totals.scheduled} already scheduled` },
          { label: "Remaining", value: String(totals.remaining) },
          { label: "Slots available", value: String(totals.availableInstances), hint: "Within section dates, before bookings" },
          { label: "Expected placed", value: String(totals.expectedPlaced) },
          { label: "Expected unscheduled", value: String(totals.expectedUnscheduled) },
        ]}
      />
      {readiness.blockers.length > 0 && (
        <Alert variant="destructive">
          <AlertTitle>{readiness.blockers.length} problem(s) stop generation</AlertTitle>
          <AlertDescription><ul className="list-disc pl-4">{readiness.blockers.map((b, i) => <li key={i}>{b.message}</li>)}</ul></AlertDescription>
        </Alert>
      )}
      {readiness.warnings.length > 0 && (
        <Alert variant="warning">
          <AlertTitle>{readiness.warnings.length} warning(s)</AlertTitle>
          <AlertDescription><ul className="list-disc pl-4">{readiness.warnings.map((w, i) => <li key={i}>{w.message}</li>)}</ul></AlertDescription>
        </Alert>
      )}
      {readiness.sections.length > 0 && (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow><TableHead>Section</TableHead><TableHead>Calendar</TableHead><TableHead className="text-right">Remaining</TableHead><TableHead className="text-right">Free slots</TableHead><TableHead className="text-right">Est. shortfall</TableHead><TableHead className="text-right">Placed / unscheduled</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {readiness.sections.map((s) => (
                <TableRow key={s.sectionId}>
                  <TableCell>{s.label}</TableCell>
                  <TableCell>{s.weeklyMode === "CUSTOM" ? "Custom" : "Inherited"}</TableCell>
                  <TableCell className="text-right tabular-nums">{s.remaining}</TableCell>
                  <TableCell className="text-right tabular-nums">{s.free.total} <span className="text-xs text-muted-foreground">of {s.instances.total}</span></TableCell>
                  <TableCell className="text-right tabular-nums">{s.estimatedShortfall}</TableCell>
                  <TableCell className="text-right tabular-nums">{s.expectedPlaced} / {s.expectedUnscheduled}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {readiness.unscheduled.length > 0 && (
        <div className="max-h-48 overflow-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Subject</TableHead><TableHead>#</TableHead><TableHead>Type</TableHead><TableHead>Why it will not be placed</TableHead></TableRow></TableHeader>
            <TableBody>
              {readiness.unscheduled.map((u) => (
                <TableRow key={`${u.planId}-${u.sequence}`}>
                  <TableCell className="font-mono text-xs">{u.subjectCode}</TableCell>
                  <TableCell className="tabular-nums">{u.sequence}</TableCell>
                  <TableCell><TypeTag type={u.type} /></TableCell>
                  <TableCell className="whitespace-normal text-xs">{u.detail ?? u.message}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

function WeekBars({ perWeek }: { perWeek: SubjectDistribution["perWeek"] }) {
  const entries = Object.entries(perWeek).sort(([a], [b]) => a.localeCompare(b));
  const max = Math.max(1, ...entries.map(([, n]) => n));
  return (
    <div className="flex h-6 items-end gap-px" role="img" aria-label={`Sessions per week across ${entries.length} week(s)`}>
      {entries.map(([week, n]) => (
        <div key={week} className="w-1.5 rounded-sm bg-informational/60" style={{ height: `${(n / max) * 100}%` }} title={`Week of ${formatShort(week)}: ${n}`} />
      ))}
    </div>
  );
}

export function TimetableGenerator({ calendarId, calendarLabel, initial, sections = [], latestPublished = null, slots, rooms }: { calendarId: string; calendarLabel: string; initial: GenerationPreview | null; sections?: { id: string; label: string }[]; latestPublished?: { id: string; version: number } | null; slots: SlotView[]; rooms: RoomView[] }) {
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  const [fromDate, setFromDate] = useState("");
  const [scope, setScope] = useState(ALL);
  const [preferences, setPreferences] = useState(true);
  const [readiness, setReadiness] = useState<Readiness | null>(null);
  const [busy, setBusy] = useState<"generate" | "publish" | "discard" | "readiness" | "revise" | "edit" | null>(null);
  const [confirm, setConfirm] = useState<"discard" | null>(null);
  const [publishPreview, setPublishPreview] = useState<PublishPreview | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [moving, setMoving] = useState<PreviewEntry | null>(null);
  const [removing, setRemoving] = useState<PreviewEntry | null>(null);
  const [moveDate, setMoveDate] = useState("");
  const [moveSlot, setMoveSlot] = useState("");
  const [moveRoom, setMoveRoom] = useState(NO_ROOM);
  const [removeReason, setRemoveReason] = useState("");

  const scoped = () => (scope === ALL ? {} : { sectionIds: [scope] });
  const options = () => ({ calendarId, ...scoped(), ...(fromDate ? { fromDate } : {}), softPreferences: preferences });

  async function changeScope(next: string) {
    setScope(next);
    setReadiness(null);
    try {
      setDraft(await apiRequest<GenerationPreview | null>(`${base}?calendarId=${calendarId}${next === ALL ? "" : `&sectionId=${next}`}`, "GET"));
    } catch (err) {
      toast.error(apiMessage(err, "The draft could not be loaded"));
    }
  }

  async function check() {
    setBusy("readiness");
    try {
      setReadiness(await apiRequest<Readiness>(`${base}/readiness`, "POST", options()));
    } catch (err) {
      toast.error(apiMessage(err, "Readiness could not be checked"));
    } finally {
      setBusy(null);
    }
  }

  async function generate() {
    setBusy("generate");
    try {
      const next = await apiRequest<GenerationPreview>(base, "POST", options());
      setDraft(next);
      setReadiness(null);
      toast.success(`Draft v${next.version} generated. Review it before publishing.`);
    } catch (err) {
      toast.error(apiMessage(err, "The timetable could not be generated"));
      await check();
    } finally {
      setBusy(null);
    }
  }

  async function revise() {
    if (!latestPublished) return;
    setBusy("revise");
    try {
      const next = await apiRequest<GenerationPreview>(`${base}/${latestPublished.id}/revision`, "POST", { mode: "NEW_ONLY", softPreferences: preferences, ...(fromDate ? { fromDate } : {}) });
      setDraft(next);
      toast.success(`Revision draft v${next.version} generated. Published lectures are unchanged.`);
    } catch (err) {
      toast.error(apiMessage(err, "The revision could not be generated"));
    } finally {
      setBusy(null);
    }
  }

  /** Revalidates the draft against today's bookings and shows what publishing would do before anything is written. */
  async function openPublish() {
    if (!draft) return;
    setBusy("publish");
    try {
      setPublishPreview(await apiRequest<PublishPreview>(`/api/v1/academic-operations/generation/${draft.id}/publish`, "GET"));
      setAcknowledged(false);
    } catch (err) {
      toast.error(apiMessage(err, "The draft could not be checked"));
    } finally {
      setBusy(null);
    }
  }

  async function publish() {
    if (!draft) return;
    setBusy("publish");
    try {
      const result = await apiRequest<{ published: number }>(`/api/v1/academic-operations/generation/${draft.id}/publish`, "POST", { acknowledgeUnscheduled: acknowledged });
      toast.success(`Published ${result.published} class(es)`);
      setDraft(null);
      setPublishPreview(null);
      router.refresh();
    } catch (err) {
      toast.error(apiMessage(err, "The draft could not be published"));
      await openPublish();
    } finally {
      setBusy(null);
    }
  }

  function startMove(entry: PreviewEntry) {
    setMoving(entry);
    setMoveDate(entry.date);
    setMoveSlot(entry.slotId);
    setMoveRoom(entry.roomId ?? NO_ROOM);
  }

  async function moveEntry() {
    if (!draft || !moving) return;
    setBusy("edit");
    try {
      setDraft(await apiRequest<GenerationPreview>(`${base}/${draft.id}/entries/${moving.plannedSessionId}`, "PATCH", { date: moveDate, slotId: moveSlot, roomId: moveRoom === NO_ROOM ? null : moveRoom }));
      toast.success("Session moved in the draft");
      setMoving(null);
    } catch (err) {
      toast.error(apiMessage(err, "The session could not be moved"));
    } finally {
      setBusy(null);
    }
  }

  async function removeEntry() {
    if (!draft || !removing) return;
    setBusy("edit");
    try {
      setDraft(await apiRequest<GenerationPreview>(`${base}/${draft.id}/entries/${removing.plannedSessionId}`, "DELETE", { reason: removeReason }));
      toast.success("Session removed from the draft and listed as unscheduled");
      setRemoving(null);
      setRemoveReason("");
    } catch (err) {
      toast.error(apiMessage(err, "The session could not be removed"));
    } finally {
      setBusy(null);
    }
  }

  async function discard() {
    if (!draft) return;
    setBusy("discard");
    try {
      await apiRequest(`/api/v1/academic-operations/generation/${draft.id}`, "DELETE");
      toast.success("Draft discarded");
      setDraft(null);
      setConfirm(null);
    } catch (err) {
      toast.error(apiMessage(err, "The draft could not be discarded"));
    } finally {
      setBusy(null);
    }
  }

  const report = draft?.report;
  const subjectLabel = (planId: string) => report?.perSubject.find((s) => s.planId === planId)?.subjectLabel ?? "Subject";

  return (
    <Section
      title={`Generate timetable · ${calendarLabel}`}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {sections.length > 0 && (
            <Select value={scope} onValueChange={changeScope} disabled={busy !== null}>
              <SelectTrigger className="h-8 w-56" aria-label="Generate for"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Whole department calendar</SelectItem>
                {sections.map((s) => <SelectItem key={s.id} value={s.id}>{s.label}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          <Label className="flex items-center gap-1.5 text-xs font-normal" htmlFor="gen-pref"><Checkbox id="gen-pref" checked={preferences} onCheckedChange={(v) => setPreferences(v === true)} /> Scheduling preferences</Label>
          <DatePicker className="w-44" placeholder="From date (optional)" value={fromDate ? isoToDate(fromDate) : undefined} onChange={(d) => setFromDate(d ? dateToIso(d) : "")} />
          <Button size="sm" variant="outline" onClick={check} disabled={busy !== null}>{busy === "readiness" ? <Loader2 className="animate-spin" /> : <ClipboardCheck />} Check readiness</Button>
          {latestPublished && !draft && <Button size="sm" variant="outline" onClick={revise} disabled={busy !== null}>{busy === "revise" && <Loader2 className="animate-spin" />} Schedule remaining sessions</Button>}
          <Button size="sm" onClick={generate} disabled={busy !== null}>
            {busy === "generate" ? <Loader2 className="animate-spin" /> : draft ? <RefreshCw /> : <CalendarClock />}
            {draft ? "Regenerate draft" : "Generate draft"}
          </Button>
        </div>
      }
    >
      {readiness && <div className="p-4 pb-0"><ReadinessPanel readiness={readiness} /></div>}
      {!draft || !report ? (
        <div className="p-4">
          <EmptyState icon={CalendarClock} title="No draft timetable" description="Generating a draft places every unscheduled planned session into free slots. Nothing is published until you review and publish it." />
        </div>
      ) : (
        <div className="space-y-4 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">Draft v{draft.version}{draft.mode === "NEW_ONLY" ? " (revision: new sessions only)" : ""} · {draft.sectionIds ? `${draft.sectionIds.length} section(s)` : "whole department"} · generated {formatDateTime(draft.createdAt)} · <StatusBadge status="pending">Not published</StatusBadge></p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setConfirm("discard")} disabled={busy !== null}>Discard</Button>
              <Button size="sm" onClick={openPublish} disabled={busy !== null || draft.entries.length === 0}>{busy === "publish" && <Loader2 className="animate-spin" />} Review and publish</Button>
            </div>
          </div>
          <StatGrid
            stats={[
              { label: "Required", value: String(report.totals.required), hint: `${report.totals.requiredTheory} T · ${report.totals.requiredPractical} P` },
              { label: "Placed", value: String(report.totals.scheduled), hint: `${report.totals.scheduledTheory} T · ${report.totals.scheduledPractical} P` },
              { label: "Unscheduled", value: String(report.totals.unscheduled) },
              { label: "Slots available", value: String(report.capacity.availableInstances), hint: `${report.capacity.theoryOnly} T · ${report.capacity.practicalOnly} P · ${report.capacity.any} any` },
              { label: "Holiday dates", value: String(report.capacity.excludedHolidayDates), hint: "Excluded from the semester" },
              { label: "Slots skipped", value: String(report.skipped.faculty + report.skipped.section + report.skipped.room), hint: `${report.skipped.faculty} faculty · ${report.skipped.section} section · ${report.skipped.room} room` },
            ]}
          />
          {report.totals.unscheduled > 0 && (
            <Alert variant="warning">
              <AlertTitle>{report.totals.unscheduled} session(s) could not be placed</AlertTitle>
              <AlertDescription>Add slots or working days to the calendar, relax the weekly pattern, or publish anyway and resolve these manually.</AlertDescription>
            </Alert>
          )}
          {report.soft && report.soft.violations.length > 0 && (
            <Alert variant="info">
              <AlertTitle>{report.soft.violations.length} scheduling preference(s) not met</AlertTitle>
              <AlertDescription><ul className="list-disc pl-4">{report.soft.violations.slice(0, 8).map((v, i) => <li key={i}>{v.message}</li>)}</ul>{report.soft.violations.length > 8 && <p className="pt-1 text-xs">and {report.soft.violations.length - 8} more. Preferences never override availability.</p>}</AlertDescription>
            </Alert>
          )}
          {report.warnings.length > 0 && (
            <Alert variant="info">
              <AlertTitle>Notes</AlertTitle>
              <AlertDescription><ul className="list-disc pl-4">{report.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></AlertDescription>
            </Alert>
          )}
          {report.conflicts.length > 0 && (
            <div className="rounded-lg border">
              <h3 className="border-b px-3 py-2 text-sm font-semibold">Conflicts ({report.conflicts.length})</h3>
              <div className="max-h-64 overflow-auto">
                <Table>
                  <TableHeader><TableRow><TableHead>Kind</TableHead><TableHead>When</TableHead><TableHead>Detail</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {report.conflicts.map((c, i) => (
                      <TableRow key={i}>
                        <TableCell><StatusBadge status="error">{c.kind.toLowerCase()}</StatusBadge></TableCell>
                        <TableCell className="whitespace-nowrap text-xs">{formatDay(c.date)}</TableCell>
                        <TableCell className="text-xs">{c.message}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}
          {report.unscheduled.length > 0 && (
            <div className="rounded-lg border">
              <h3 className="border-b px-3 py-2 text-sm font-semibold">Unscheduled sessions ({report.unscheduled.length})</h3>
              <div className="max-h-64 overflow-auto">
                <Table>
                  <TableHeader><TableRow><TableHead>Subject</TableHead><TableHead>#</TableHead><TableHead>Type</TableHead><TableHead>Reason</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {report.unscheduled.map((u) => (
                      <TableRow key={u.plannedSessionId}>
                        <TableCell className="max-w-56 truncate">{subjectLabel(u.planId)}</TableCell>
                        <TableCell className="tabular-nums">{u.sequence}</TableCell>
                        <TableCell><TypeTag type={u.type} /></TableCell>
                        <TableCell className="whitespace-normal text-xs">{u.reason === "REMOVED_FROM_DRAFT" ? <><StatusBadge status="neutral">Removed</StatusBadge> {u.detail}</> : (u.detail ?? u.message)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}
          <div className="rounded-lg border">
            <h3 className="border-b px-3 py-2 text-sm font-semibold">Distribution by subject</h3>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Subject</TableHead>
                    <TableHead className="text-right">Placed</TableHead>
                    <TableHead className="text-right">T / P</TableHead>
                    <TableHead>Range</TableHead>
                    <TableHead>Per week</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {report.perSubject.map((s) => (
                    <TableRow key={s.planId}>
                      <TableCell className="max-w-56 truncate">{s.subjectLabel}</TableCell>
                      <TableCell className="text-right tabular-nums">{s.scheduled}/{s.required}{s.unscheduled > 0 && <span className="text-destructive"> ({s.unscheduled} left)</span>}</TableCell>
                      <TableCell className="text-right tabular-nums">{s.theoryScheduled} / {s.practicalScheduled}</TableCell>
                      <TableCell className="whitespace-nowrap text-xs">{s.firstDate && s.lastDate ? `${formatShort(s.firstDate)} – ${formatShort(s.lastDate)}` : "—"}</TableCell>
                      <TableCell><WeekBars perWeek={s.perWeek} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
          <div className="rounded-lg border">
            <h3 className="border-b px-3 py-2 text-sm font-semibold">Placements{draft.entries.length > PREVIEW_ROWS ? ` (first ${PREVIEW_ROWS} of ${draft.entries.length})` : ` (${draft.entries.length})`}</h3>
            <div className="max-h-96 overflow-auto">
              <Table>
                <TableHeader>
                  <TableRow><TableHead>Date</TableHead><TableHead>Time</TableHead><TableHead>Subject</TableHead><TableHead>Section</TableHead><TableHead>#</TableHead><TableHead>Type</TableHead><TableHead>Topic</TableHead><TableHead className="w-10"><span className="sr-only">Edit</span></TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {draft.entries.slice(0, PREVIEW_ROWS).map((e) => (
                    <TableRow key={e.plannedSessionId}>
                      <TableCell className="whitespace-nowrap text-xs">{formatDay(e.date)}</TableCell>
                      <TableCell className="font-mono text-xs">{timeRange(e.startMinutes, e.endMinutes)}</TableCell>
                      <TableCell className="max-w-48 truncate"><span className="font-mono text-xs">{e.subjectCode}</span> {e.subjectName}</TableCell>
                      <TableCell>{e.sectionName}</TableCell>
                      <TableCell className="tabular-nums">{e.sequence}</TableCell>
                      <TableCell><TypeTag type={e.type} /></TableCell>
                      <TableCell className="max-w-64 truncate">{e.topic}</TableCell>
                      <TableCell>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-xs" aria-label={`Edit ${e.subjectCode} session ${e.sequence}`}><MoreHorizontal /></Button></DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => startMove(e)}>Move</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => { setRemoving(e); setRemoveReason(""); }}>Remove from draft</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        </div>
      )}
      <Dialog open={!!publishPreview} onOpenChange={(v) => !v && busy !== "publish" && setPublishPreview(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Publish draft v{publishPreview?.version}?</DialogTitle>
            <DialogDescription>Checked against the current bookings just now. Completed, cancelled and already scheduled classes are not touched.</DialogDescription>
          </DialogHeader>
          {publishPreview && (
            <div className="space-y-3">
              <p className="text-sm"><span className="font-semibold tabular-nums">{publishPreview.lectures}</span> required class(es) become visible to faculty and students.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <ul className="space-y-1 rounded-md border p-2 text-xs">{publishPreview.bySection.map((x) => <li key={x.sectionId} className="flex justify-between"><span>Section {x.sectionName}</span><span className="tabular-nums">{x.lectures}</span></li>)}</ul>
                <ul className="max-h-40 space-y-1 overflow-auto rounded-md border p-2 text-xs">{publishPreview.bySubject.map((x) => <li key={x.planId} className="flex justify-between gap-2"><span className="truncate">{x.subjectCode} · {x.sectionName}</span><span className="tabular-nums">{x.lectures} · {formatShort(x.first)}–{formatShort(x.last)}</span></li>)}</ul>
              </div>
              {(publishPreview.taken > 0 || publishPreview.past > 0) && (
                <Alert variant="destructive"><AlertTitle>The draft is out of date</AlertTitle><AlertDescription>{publishPreview.taken > 0 && `${publishPreview.taken} session(s) have been scheduled since. `}{publishPreview.past > 0 && `${publishPreview.past} class(es) are now in the past. `}Regenerate the draft.</AlertDescription></Alert>
              )}
              {publishPreview.conflicts.length > 0 && (
                <Alert variant="destructive">
                  <AlertTitle>{publishPreview.conflicts.length} conflict(s) block publishing</AlertTitle>
                  <AlertDescription><ul className="list-disc pl-4">{publishPreview.conflicts.slice(0, 8).map((c, i) => <li key={i}>{c.message}</li>)}</ul>Move or remove those sessions, or regenerate the draft.</AlertDescription>
                </Alert>
              )}
              {publishPreview.unscheduled.length > 0 && (
                <Alert variant="warning">
                  <AlertTitle>{publishPreview.unscheduled.length} session(s) stay unscheduled</AlertTitle>
                  <AlertDescription>
                    <ul className="max-h-32 list-disc overflow-auto pl-4">{publishPreview.unscheduled.map((u) => <li key={u.plannedSessionId}>{u.subjectLabel} #{u.sequence}{u.reason === "REMOVED_FROM_DRAFT" ? " (removed)" : ""}: {u.detail}</li>)}</ul>
                    <Label className="mt-2 flex items-center gap-2 font-normal" htmlFor="ack-unscheduled"><Checkbox id="ack-unscheduled" checked={acknowledged} onCheckedChange={(v) => setAcknowledged(v === true)} /> I understand these sessions still need to be scheduled</Label>
                  </AlertDescription>
                </Alert>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPublishPreview(null)} disabled={busy === "publish"}>Back to draft</Button>
            <Button onClick={publish} disabled={busy === "publish" || !publishPreview?.canPublish || (publishPreview.requiresAcknowledgement && !acknowledged)}>{busy === "publish" && <Loader2 className="animate-spin" />} Publish timetable</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!moving} onOpenChange={(v) => !v && busy !== "edit" && setMoving(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Move session in the draft</DialogTitle>
            <DialogDescription>{moving?.subjectCode} · Section {moving?.sectionName} · lecture {moving?.sequence}. The new slot is checked against published classes and the rest of the draft.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="mv-date">Date</Label><DatePicker id="mv-date" className="w-full" value={moveDate ? isoToDate(moveDate) : undefined} onChange={(d) => setMoveDate(d ? dateToIso(d) : "")} /></div>
            <div className="space-y-1.5">
              <Label htmlFor="mv-slot">Slot</Label>
              <Select value={moveSlot} onValueChange={setMoveSlot}>
                <SelectTrigger id="mv-slot" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{slots.filter((x) => x.kind === "LECTURE").map((x) => <SelectItem key={x.id} value={x.id}>{x.label ?? `Slot ${x.number}`} · {timeRange(x.startMinutes, x.endMinutes)}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="mv-room">Room</Label>
              <Select value={moveRoom} onValueChange={setMoveRoom}>
                <SelectTrigger id="mv-room" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value={NO_ROOM}>No room</SelectItem>{rooms.filter((r) => r.isActive).map((r) => <SelectItem key={r.id} value={r.id}>{r.code} · {r.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMoving(null)} disabled={busy === "edit"}>Cancel</Button>
            <Button onClick={moveEntry} disabled={busy === "edit" || !moveDate || !moveSlot}>{busy === "edit" && <Loader2 className="animate-spin" />} Move</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!removing} onOpenChange={(v) => !v && busy !== "edit" && setRemoving(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Remove session from the draft</DialogTitle>
            <DialogDescription>{removing?.subjectCode} · Section {removing?.sectionName} · lecture {removing?.sequence}. It is listed as unscheduled with your reason and can be scheduled later with Add class.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="rm-reason">Reason</Label>
            <Textarea id="rm-reason" rows={3} value={removeReason} onChange={(e) => setRemoveReason(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemoving(null)} disabled={busy === "edit"}>Cancel</Button>
            <Button variant="destructive" onClick={removeEntry} disabled={busy === "edit" || removeReason.trim().length < 3}>{busy === "edit" && <Loader2 className="animate-spin" />} Remove</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog open={confirm === "discard"} onOpenChange={(v) => !v && setConfirm(null)} title="Discard this draft?" description="The draft is deleted. Published lectures are not affected." confirmLabel="Discard draft" destructive pending={busy === "discard"} onConfirm={discard} />
    </Section>
  );
}
