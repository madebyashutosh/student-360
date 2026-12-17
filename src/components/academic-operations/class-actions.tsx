"use client";

import { Loader2, Wand2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { DatePicker } from "@/components/shared/date-picker";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest } from "@/lib/api/client";
import type { LectureChangePreview } from "@/modules/academic-operations/management";
import type { LectureDetail } from "@/modules/academic-operations/lecture-detail";
import type { PlanClassOptions } from "@/modules/academic-operations/required-class";
import { CANCEL_RESOLUTIONS, CANCEL_RESOLUTION_LABELS, timeRange, type CancelResolution, type ChangePreview, type PlanDetail, type PlanFacultyImpact, type RoomView, type SlotView } from "@/modules/academic-operations/shared";
import type { LectureSubtopicOption } from "@/modules/academic-operations/teaching-calc";
import { ChangePreviewPanel } from "./change-preview";
import { ExtraTag, TypeTag, apiMessage, dateToIso, formatDay, isoToDate } from "./ops-ui";
import { useEligibleFaculty } from "./use-eligible-faculty";

const base = "/api/v1/academic-operations";
const NO_ROOM = "__none__";

export type ClassActionKind = "reschedule" | "restore" | "cancel" | "faculty" | "room" | "not-conducted" | "convert" | "complete" | "issue";

const TITLES: Record<ClassActionKind, string> = {
  reschedule: "Reschedule class",
  restore: "Restore class",
  cancel: "Cancel class",
  faculty: "Change faculty",
  room: "Change room",
  "not-conducted": "Mark as not conducted",
  convert: "Count as a required class",
  complete: "Mark as completed",
  issue: "Report an issue",
};
export const actionTitle = (kind: ClassActionKind) => TITLES[kind];

interface Props {
  kind: ClassActionKind | null;
  detail: LectureDetail;
  slots: SlotView[];
  rooms: RoomView[];
  onClose: () => void;
  /** Called after the server accepted the change; the drawer reloads the class and the timetable refreshes. */
  onDone: () => void;
}

/** One dialog for every class action. Each posts to its own server endpoint, which re-validates everything itself. */
export function ClassActionDialog(props: Props) {
  // Mounted per action and class, so every dialog starts from the class's current values.
  return props.kind ? <ClassActionForm key={`${props.kind}:${props.detail.lecture.id}`} {...props} /> : null;
}

const todayIso = () => new Date().toISOString().slice(0, 10);

function ClassActionForm({ kind, detail, slots, rooms, onClose, onDone }: Props) {
  const l = detail.lecture;
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState("");
  const [date, setDate] = useState(l.date);
  const [slotId, setSlotId] = useState(l.slotId);
  const [roomId, setRoomId] = useState(l.roomId ?? NO_ROOM);
  const [facultyId, setFacultyId] = useState("");
  const [resolution, setResolution] = useState<CancelResolution>("LEAVE");
  const [scope, setScope] = useState<"CLASS" | "PLAN">("CLASS");
  const [plannedSessionId, setPlannedSessionId] = useState("");
  const [options, setOptions] = useState<PlanClassOptions | null>(null);
  const [cancelPreview, setCancelPreview] = useState<{ key: string; data: ChangePreview } | null>(null);
  const [preview, setPreview] = useState<{ key: string; data: LectureChangePreview } | null>(null);
  const [planImpact, setPlanImpact] = useState<{ key: string; data: PlanFacultyImpact } | null>(null);
  const [plan, setPlan] = useState<PlanDetail | null>(null);
  const [actualDate, setActualDate] = useState(l.date > todayIso() ? todayIso() : l.date);
  const [actualTopic, setActualTopic] = useState(l.topic ?? "");
  const [confirmed, setConfirmed] = useState(false);
  const [subtopics, setSubtopics] = useState<LectureSubtopicOption | null>(null);
  const [none, setNone] = useState(false);
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<Map<string, boolean>>(new Map());

  const lectureSlots = slots.filter((s) => s.kind === "LECTURE");
  const manager = detail.actions.manage;
  const eligible = useEligibleFaculty(kind === "faculty" ? { subjectId: l.subjectId, sectionId: l.sectionId, academicYear: l.academicYear } : null).faculty.filter((f) => f.id !== l.facultyId);
  const usableRooms = rooms.filter((r) => r.isActive && (!r.departmentId || r.departmentId === l.departmentId));

  // Required sessions that a converted extra class could count towards.
  useEffect(() => {
    if (kind !== "convert" || !l.planId) return;
    let live = true;
    apiRequest<PlanClassOptions>(`${base}/plans/${l.planId}/class-options`, "GET").then((o) => live && setOptions(o)).catch((e) => live && toast.error(apiMessage(e, "Planned sessions could not be loaded")));
    return () => { live = false; };
  }, [kind, l.planId]);

  useEffect(() => {
    if (kind !== "complete") return;
    let live = true;
    apiRequest<LectureSubtopicOption | null>(`${base}/lectures/${l.id}/teaching-subtopics`, "GET").then((o) => live && setSubtopics(o)).catch(() => live && setSubtopics(null));
    return () => { live = false; };
  }, [kind, l.id]);

  useEffect(() => {
    if (kind !== "faculty" || scope !== "PLAN" || !l.planId) return;
    let live = true;
    apiRequest<PlanDetail>(`${base}/plans/${l.planId}`, "GET").then((p) => live && setPlan(p)).catch(() => live && setPlan(null));
    return () => { live = false; };
  }, [kind, scope, l.planId]);

  // Dry runs: the same server checks the change will apply, refreshed whenever the proposal changes.
  const previewBody =
    kind === "reschedule" || kind === "restore"
      ? { kind: kind === "reschedule" ? "RESCHEDULE" : "RESTORE", date, slotId, roomId: roomId === NO_ROOM ? null : roomId }
      : kind === "room"
        ? { kind: "ROOM", roomId: roomId === NO_ROOM ? null : roomId }
        : kind === "faculty" && scope === "CLASS" && facultyId
          ? { kind: "FACULTY", facultyId }
          : null;
  const previewKey = previewBody ? `${l.id}:${JSON.stringify(previewBody)}` : null;
  useEffect(() => {
    if (!previewBody || !previewKey || (kind === "restore" && !manager)) return;
    let live = true;
    const timer = setTimeout(() => {
      apiRequest<LectureChangePreview>(`${base}/lectures/${l.id}/preview`, "POST", previewBody)
        .then((data) => live && setPreview({ key: previewKey, data }))
        .catch((e) => live && toast.error(apiMessage(e, "The change could not be checked")));
    }, 250);
    return () => { live = false; clearTimeout(timer); };
    // previewBody is derived from previewKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewKey]);

  const cancelKey = kind === "cancel" && resolution !== "LEAVE" ? `${l.id}:${resolution}` : null;
  useEffect(() => {
    if (!cancelKey) return;
    let live = true;
    apiRequest<ChangePreview>(`${base}/lectures/${l.id}/cancel?resolution=${resolution}`, "GET").then((data) => live && setCancelPreview({ key: cancelKey, data })).catch((e) => live && toast.error(apiMessage(e, "The preview could not be loaded")));
    return () => { live = false; };
  }, [cancelKey, l.id, resolution]);

  const impactKey = kind === "faculty" && scope === "PLAN" && l.planId && facultyId ? `${l.planId}:${facultyId}` : null;
  useEffect(() => {
    if (!impactKey || !l.planId) return;
    let live = true;
    apiRequest<PlanFacultyImpact>(`${base}/plans/${l.planId}/faculty-preview`, "POST", { facultyId }).then((data) => live && setPlanImpact({ key: impactKey, data })).catch((e) => live && toast.error(apiMessage(e, "The impact could not be calculated")));
    return () => { live = false; };
  }, [impactKey, l.planId, facultyId]);

  const currentPreview = preview && preview.key === previewKey ? preview.data : null;
  const currentImpact = planImpact && planImpact.key === impactKey ? planImpact.data : null;
  const currentCancel = cancelPreview && cancelPreview.key === cancelKey ? cancelPreview.data : null;

  const all = subtopics?.topics.flatMap((t) => t.subtopics.map((s) => ({ ...s, topic: t.name }))) ?? [];
  const planned = all.filter((s) => subtopics?.plannedSubtopicIds.includes(s.id));
  const others = all.filter((s) => !subtopics?.plannedSubtopicIds.includes(s.id) && `${s.topic} ${s.name}`.toLowerCase().includes(search.trim().toLowerCase()));
  const toggle = (id: string, on: boolean) => setPicked((p) => { const n = new Map(p); if (on) n.set(id, true); else n.delete(id); return n; });

  async function submit() {
    if (!kind) return;
    setBusy(true);
    try {
      const room = roomId === NO_ROOM ? null : roomId;
      if (kind === "reschedule") await apiRequest(`${base}/lectures/${l.id}/reschedule`, "POST", { date, slotId, roomId: room, reason });
      else if (kind === "restore") await apiRequest(`${base}/lectures/${l.id}/restore`, "POST", manager ? { reason, date, slotId, roomId: room } : { reason });
      else if (kind === "cancel") await apiRequest(`${base}/lectures/${l.id}/cancel`, "POST", { reason, resolution });
      else if (kind === "room") await apiRequest(`${base}/lectures/${l.id}/room`, "POST", { roomId: room, reason });
      else if (kind === "faculty" && scope === "CLASS") await apiRequest(`${base}/lectures/${l.id}/reassign`, "POST", { facultyId, reason });
      else if (kind === "faculty" && l.planId && plan) await apiRequest(`${base}/plans/${l.planId}`, "PATCH", { facultyId, theoryRoomId: plan.theoryRoomId, practicalRoomId: plan.practicalRoomId, propagate: "FUTURE_UNCHANGED", acknowledgeImpact: true });
      else if (kind === "not-conducted") await apiRequest(`${base}/lectures/${l.id}/not-conducted`, "POST", { reason });
      else if (kind === "convert") await apiRequest(`${base}/lectures/${l.id}/convert`, "POST", { plannedSessionId, reason });
      else if (kind === "issue") await apiRequest(`${base}/lectures/${l.id}/issue`, "POST", { note: reason });
      else if (kind === "complete") {
        await apiRequest(`${base}/lectures/${l.id}/complete`, "POST", {
          actualDate,
          remarks: reason,
          facultyConfirmed: true,
          ...(subtopics ? (none ? { noSyllabusTopic: true } : { taughtSubtopics: [...picked].map(([id, complete]) => ({ id, complete })) }) : { actualTopic }),
        });
      }
      toast.success(`${TITLES[kind]}: done`);
      onDone();
    } catch (err) {
      toast.error(apiMessage(err, "The change could not be applied"));
    } finally {
      setBusy(false);
    }
  }

  async function suggest() {
    try {
      const found = await apiRequest<{ date: string; slotId: string; startMinutes: number; endMinutes: number } | null>(`${base}/lectures/${l.id}/suggest`, "GET");
      if (!found) return toast.info("No free slot was found for this class");
      setDate(found.date);
      setSlotId(found.slotId);
      toast.success(`Suggested ${formatDay(found.date)}, ${timeRange(found.startMinutes, found.endMinutes)}`);
    } catch (err) {
      toast.error(apiMessage(err, "No suggestion could be made"));
    }
  }

  const reasonOk = reason.trim().length >= 3;
  const previewOk = !previewBody || (kind === "restore" && !manager) || (currentPreview?.ok ?? false);
  const needsReason = kind !== "complete" && kind !== "faculty";
  const topicOk = !subtopics ? actualTopic.trim().length >= 2 : none || picked.size > 0;
  const canSubmit =
    kind === "complete"
      ? !!actualDate && confirmed && topicOk
      : kind === "faculty"
        ? !!facultyId && (scope === "PLAN" ? !!plan && !!currentImpact : reasonOk && previewOk)
        : kind === "convert"
          ? !!plannedSessionId && reasonOk
          : kind === "reschedule" || kind === "room" || kind === "restore"
            ? reasonOk && previewOk && !(kind === "reschedule" && date === l.date && slotId === l.slotId && (roomId === NO_ROOM ? null : roomId) === l.roomId)
            : reasonOk;

  const movable = kind === "reschedule" || (kind === "restore" && manager);
  const convertible = options?.unscheduled.filter((u) => u.type === l.type) ?? [];

  return (
    <Dialog open={!!kind} onOpenChange={(v) => !v && !busy && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{kind ? TITLES[kind] : ""}</DialogTitle>
          <DialogDescription className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-xs">{l.subjectCode}</span> <TypeTag type={l.type} /> {l.kind === "EXTRA" && <ExtraTag />} · Section {l.sectionName} · {formatDay(l.date)} {timeRange(l.startMinutes, l.endMinutes)}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {(movable || kind === "room") && (
            <div className="grid gap-3 sm:grid-cols-2">
              {movable && (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="act-date">{kind === "restore" ? "Date" : "New date"}</Label>
                    <DatePicker id="act-date" className="w-full" value={date ? isoToDate(date) : undefined} onChange={(d) => setDate(d ? dateToIso(d) : "")} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="act-slot">Slot</Label>
                    <Select value={slotId} onValueChange={setSlotId}>
                      <SelectTrigger id="act-slot" className="w-full"><SelectValue placeholder="Select slot" /></SelectTrigger>
                      <SelectContent>{lectureSlots.map((s) => <SelectItem key={s.id} value={s.id}>{s.label ?? `Slot ${s.number}`} · {timeRange(s.startMinutes, s.endMinutes)}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                </>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="act-room">Room</Label>
                <Select value={roomId} onValueChange={setRoomId}>
                  <SelectTrigger id="act-room" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_ROOM}>No room</SelectItem>
                    {usableRooms.map((r) => <SelectItem key={r.id} value={r.id}>{r.code} · {r.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              {kind === "reschedule" && <div className="flex items-end"><Button type="button" variant="outline" onClick={suggest}><Wand2 /> Suggest a slot</Button></div>}
            </div>
          )}

          {kind === "restore" && !manager && <Alert variant="info"><AlertTitle>The class returns to its original slot</AlertTitle><AlertDescription>It is checked for clashes first. A schedule manager can restore it to a different time.</AlertDescription></Alert>}

          {previewBody && !(kind === "restore" && !manager) && (
            <div className="space-y-2 rounded-md border p-3 text-sm" aria-live="polite">
              <div className="grid gap-1 sm:grid-cols-2">
                <p><span className="text-xs text-muted-foreground">Current</span><br />{formatDay(l.date)} {timeRange(l.startMinutes, l.endMinutes)}{l.roomLabel ? ` · ${l.roomLabel}` : ""} · {l.facultyName}</p>
                <p><span className="text-xs text-muted-foreground">Proposed</span><br />{currentPreview?.proposed ? `${formatDay(currentPreview.proposed.date)} ${timeRange(currentPreview.proposed.startMinutes, currentPreview.proposed.endMinutes)}` : "…"}</p>
              </div>
              {!currentPreview && <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Checking…</p>}
              {currentPreview?.ok && <p className="text-success">No conflicts. Faculty, room, section and calendar are free.</p>}
              {currentPreview && currentPreview.errors.length > 0 && <ul className="list-disc pl-4 text-destructive">{currentPreview.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>}
              {currentPreview && currentPreview.conflicts.length > 0 && (
                <ul className="list-disc pl-4 text-destructive">{currentPreview.conflicts.map((c, i) => <li key={i}><span className="font-medium">{c.kind.toLowerCase()}:</span> {c.message}</li>)}</ul>
              )}
              {currentPreview && currentPreview.affected.length > 0 && <ul className="list-disc pl-4 text-warning">{currentPreview.affected.map((a, i) => <li key={i}>{a.message}</li>)}</ul>}
              <p className="text-xs text-muted-foreground">No other class is moved automatically.</p>
            </div>
          )}

          {kind === "faculty" && (
            <>
              {detail.actions.changePlanFaculty && (
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium">Apply to</legend>
                  <RadioGroup value={scope} onValueChange={(v) => setScope(v === "PLAN" ? "PLAN" : "CLASS")}>
                    <div className="flex items-center gap-2"><RadioGroupItem id="fs-class" value="CLASS" /><Label htmlFor="fs-class" className="font-normal">This class only</Label></div>
                    <div className="flex items-center gap-2"><RadioGroupItem id="fs-plan" value="PLAN" /><Label htmlFor="fs-plan" className="font-normal">The plan: this and every future class that still follows it</Label></div>
                  </RadioGroup>
                </fieldset>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="act-faculty">New faculty</Label>
                <Select value={facultyId} onValueChange={setFacultyId}>
                  <SelectTrigger id="act-faculty" className="w-full"><SelectValue placeholder="Select faculty" /></SelectTrigger>
                  <SelectContent>{eligible.map((f) => <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              {scope === "PLAN" && currentImpact && (
                <div className="space-y-1 rounded-md border p-3 text-sm">
                  <p><span className="font-semibold tabular-nums">{currentImpact.updatable.length}</span> future class(es) will move to {currentImpact.toFacultyName}.</p>
                  <p className="text-muted-foreground">{currentImpact.overridden.length} individually reassigned class(es) keep their faculty · {currentImpact.clashing.length} class(es) the new faculty cannot take stay as they are · {currentImpact.completedUntouched} completed class(es) are never changed.</p>
                </div>
              )}
              {scope === "PLAN" && facultyId && !currentImpact && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Calculating the impact…</p>}
            </>
          )}

          {kind === "cancel" && (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">What happens to the lost coverage?</legend>
              {l.kind === "EXTRA" ? (
                <p className="text-sm text-muted-foreground">An extra class is not part of the requirement, so nothing needs to be replaced.</p>
              ) : (
                <RadioGroup value={resolution} onValueChange={(v) => setResolution(CANCEL_RESOLUTIONS.find((r) => r === v) ?? "LEAVE")}>
                  {CANCEL_RESOLUTIONS.map((r) => (
                    <div key={r} className="flex items-center gap-2"><RadioGroupItem id={`cr-${r}`} value={r} /><Label htmlFor={`cr-${r}`} className="font-normal">{CANCEL_RESOLUTION_LABELS[r]}</Label></div>
                  ))}
                </RadioGroup>
              )}
              {cancelKey && !currentCancel && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Calculating affected classes…</p>}
              {currentCancel && <ChangePreviewPanel preview={currentCancel} />}
            </fieldset>
          )}

          {kind === "convert" && (
            <div className="space-y-1.5">
              <Label htmlFor="act-session">Required session it replaces</Label>
              <Select value={plannedSessionId} onValueChange={setPlannedSessionId}>
                <SelectTrigger id="act-session" className="w-full"><SelectValue placeholder={options ? (convertible.length ? "Select a session" : "No open session of this type") : "Loading…"} /></SelectTrigger>
                <SelectContent>{convertible.map((u) => <SelectItem key={u.id} value={u.id}>#{u.sequence} · {u.topic}</SelectItem>)}</SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">From then on this class counts towards the requirement. The conversion is recorded in the change history.</p>
            </div>
          )}

          {kind === "complete" && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="act-actual">Date conducted</Label>
                <DatePicker id="act-actual" className="w-full" value={actualDate ? isoToDate(actualDate) : undefined} onChange={(d) => setActualDate(d ? dateToIso(d) : "")} />
              </div>
              {subtopics ? (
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
                          <p className="text-xs font-medium">{subtopics.plannedLecture ? `Planned for lecture ${subtopics.plannedLecture}` : "Planned for this class"}</p>
                          {planned.length ? <ul className="space-y-1 pl-1 pt-1" aria-label="Planned subtopics">{planned.map((s) => item(s, false))}</ul> : <p className="pl-1 text-xs text-muted-foreground">No subtopic is planned for this class.</p>}
                        </div>
                        <div className="space-y-1 border-t pt-2">
                          <Label htmlFor="act-search" className="text-xs font-medium">Another subtopic from the syllabus</Label>
                          <Input id="act-search" placeholder="Search subtopics or topics" value={search} onChange={(e) => setSearch(e.target.value)} disabled={none} />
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
                  <Label htmlFor="act-topic">Topic covered</Label>
                  <Input id="act-topic" value={actualTopic} onChange={(e) => setActualTopic(e.target.value)} />
                </div>
              )}
              <div className="flex items-center gap-2">
                <Checkbox id="act-confirm" checked={confirmed} onCheckedChange={(v) => setConfirmed(v === true)} />
                <Label htmlFor="act-confirm" className="font-normal">I confirm this class was conducted</Label>
              </div>
            </div>
          )}

          {kind !== "faculty" || scope === "CLASS" ? (
            <div className="space-y-1.5">
              <Label htmlFor="act-reason">{kind === "complete" ? "Remarks (optional)" : kind === "issue" ? "Describe the issue" : "Reason"}</Label>
              <Textarea id="act-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={kind === "complete" ? "Teaching remarks" : kind === "issue" ? "Visible to the department's schedule managers" : "Recorded in the change history"} />
              {needsReason && reason.length > 0 && !reasonOk && <p className="text-xs text-destructive">Enter at least 3 characters.</p>}
            </div>
          ) : null}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Back</Button>
          <Button variant={kind === "cancel" ? "destructive" : "default"} onClick={submit} disabled={busy || !canSubmit}>
            {busy && <Loader2 className="animate-spin" />} {kind ? TITLES[kind] : "Apply"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
