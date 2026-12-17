"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { DatePicker } from "@/components/shared/date-picker";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest } from "@/lib/api/client";
import type { Conflict } from "@/modules/academic-operations/engine";
import type { PlanClassOptions } from "@/modules/academic-operations/required-class";
import { LECTURE_TYPES, TYPE_LABELS, timeRange, type FilterOptions, type PlanSummary, type SlotView } from "@/modules/academic-operations/shared";
import { apiMessage, dateToIso, isoToDate } from "./ops-ui";
import { useEligibleFaculty } from "./use-eligible-faculty";

const base = "/api/v1/academic-operations";
const NO_ROOM = "__none__";
const NEW_TOPIC = "__new__";

type Type = (typeof LECTURE_TYPES)[number];

export interface AddClassContext {
  calendarId: string;
  departmentId: string;
  academicYear: string;
  semester: number;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  calendar: AddClassContext;
  plans: PlanSummary[];
  options: Pick<FilterOptions, "subjects" | "sections" | "rooms">;
  slots: SlotView[];
  /** Pre-filled from the timetable cell the user clicked. */
  initial?: { date?: string; slotId?: string };
  onDone: (lectureId: string) => void;
}

/** One workflow for every class a coordinator adds: required (a planned session or a new one) or extra. */
export function AddClassDialog(props: Props) {
  // Mounted per opening, so the form always starts empty (or with the clicked date and slot).
  return props.open ? <AddClassForm key={`${props.initial?.date ?? ""}|${props.initial?.slotId ?? ""}`} {...props} /> : null;
}

function AddClassForm({ open, onOpenChange, calendar, plans, options, slots, initial, onDone }: Props) {
  const lectureSlots = slots.filter((s) => s.kind === "LECTURE");
  const [kind, setKind] = useState<"REQUIRED" | "EXTRA">("REQUIRED");
  const [busy, setBusy] = useState(false);
  const [planId, setPlanId] = useState("");
  const [classOptions, setClassOptions] = useState<PlanClassOptions | null>(null);
  const [source, setSource] = useState<"EXISTING" | "NEW">("EXISTING");
  const [plannedSessionId, setPlannedSessionId] = useState("");
  const [type, setType] = useState<Type>("THEORY");
  const [topic, setTopic] = useState("");
  const [duration, setDuration] = useState("");
  const [topicChoice, setTopicChoice] = useState(NEW_TOPIC);
  const [newTopicName, setNewTopicName] = useState("");
  const [moduleTitle, setModuleTitle] = useState("");
  const [subtopicName, setSubtopicName] = useState("");
  const [subtopicMinutes, setSubtopicMinutes] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [facultyId, setFacultyId] = useState("");
  const [date, setDate] = useState(initial?.date ?? "");
  const [slotId, setSlotId] = useState(initial?.slotId ?? "");
  const [roomOverride, setRoomOverride] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [check, setCheck] = useState<{ key: string; ok: boolean; errors: string[]; conflicts: Conflict[] } | null>(null);

  const plan = plans.find((p) => p.id === planId);
  useEffect(() => {
    if (!planId) return;
    let live = true;
    apiRequest<PlanClassOptions>(`${base}/plans/${planId}/class-options`, "GET")
      .then((o) => {
        if (!live) return;
        setClassOptions(o);
        setSource(o.unscheduled.length ? "EXISTING" : "NEW");
        setPlannedSessionId("");
        setFacultyId(o.facultyId);
      })
      .catch((e) => live && toast.error(apiMessage(e, "The plan could not be loaded")));
    return () => { live = false; };
  }, [planId]);

  const session = classOptions?.unscheduled.find((u) => u.id === plannedSessionId);
  const effectiveType: Type = kind === "REQUIRED" && source === "EXISTING" && session ? session.type : type;
  const target = kind === "REQUIRED" ? (plan ? { subjectId: plan.subjectId, sectionId: plan.sectionId, academicYear: plan.academicYear } : null) : subjectId && sectionId ? { subjectId, sectionId, academicYear: calendar.academicYear } : null;
  const eligible = useEligibleFaculty(target).faculty;

  // The room follows the plan's room for the class type until the user picks one.
  const roomId = roomOverride ?? (kind === "REQUIRED" && plan ? ((effectiveType === "THEORY" ? plan.theoryRoomId : plan.practicalRoomId) ?? NO_ROOM) : NO_ROOM);

  const subjects = options.subjects.filter((s) => s.departmentId === calendar.departmentId && s.semester === calendar.semester);
  const sections = options.sections.filter((s) => s.departmentId === calendar.departmentId);
  const rooms = options.rooms.filter((r) => r.isActive && (!r.departmentId || r.departmentId === calendar.departmentId));

  // Same server-side checks the placement itself applies, shown before anything is saved.
  const checkBody = target && facultyId && date && slotId ? { ...target, type: effectiveType, date, slotId, facultyId, roomId: roomId === NO_ROOM ? null : roomId } : null;
  const checkKey = checkBody ? JSON.stringify(checkBody) : null;
  useEffect(() => {
    if (!checkBody || !checkKey) return;
    let live = true;
    const timer = setTimeout(() => {
      apiRequest<{ ok: boolean; errors: string[]; conflicts: Conflict[] }>(`${base}/placement-preview`, "POST", checkBody)
        .then((r) => live && setCheck({ key: checkKey, ...r }))
        .catch((e) => live && toast.error(apiMessage(e, "The placement could not be checked")));
    }, 250);
    return () => { live = false; clearTimeout(timer); };
    // checkBody is derived from checkKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkKey]);
  const current = check && check.key === checkKey ? check : null;

  const structured = !!classOptions?.structured;
  const demandOk =
    kind === "EXTRA"
      ? !!subjectId && !!sectionId && topic.trim().length >= 2
      : source === "EXISTING"
        ? !!plannedSessionId
        : structured
          ? subtopicName.trim().length >= 1 && (topicChoice !== NEW_TOPIC || newTopicName.trim().length >= 1)
          : topic.trim().length >= 2;
  const reasonRequired = kind === "EXTRA" || source === "NEW";
  const reasonOk = reason.trim().length >= 3 || (!reasonRequired && reason.trim().length === 0);
  const ready = demandOk && !!facultyId && !!date && !!slotId && reasonOk && (current?.ok ?? false);

  async function submit() {
    setBusy(true);
    try {
      const placement = { date, slotId, facultyId, roomId: roomId === NO_ROOM ? null : roomId };
      let result: { id: string };
      if (kind === "EXTRA") {
        result = await apiRequest<{ id: string }>(`${base}/lectures`, "POST", { subjectId, sectionId, academicYear: calendar.academicYear, type, topic, reason, ...placement });
      } else if (source === "EXISTING") {
        result = await apiRequest<{ id: string }>(`${base}/required-classes`, "POST", { mode: "EXISTING", plannedSessionId, ...(reason.trim() ? { reason } : {}), ...placement });
      } else {
        result = await apiRequest<{ id: string }>(`${base}/required-classes`, "POST", {
          mode: "NEW",
          planId,
          type,
          reason,
          ...placement,
          ...(structured
            ? {
                structure: {
                  ...(topicChoice === NEW_TOPIC ? { newTopic: { name: newTopicName, ...(moduleTitle.trim() ? { moduleTitle } : {}) } } : { topicId: topicChoice }),
                  subtopic: { name: subtopicName, ...(subtopicMinutes ? { estimatedMinutes: Number(subtopicMinutes) } : {}) },
                },
              }
            : { topic, ...(duration ? { durationMinutes: Number(duration) } : {}) }),
        });
      }
      toast.success(kind === "EXTRA" ? "Extra class added" : source === "NEW" ? "Required class added to the plan and scheduled" : "Required class scheduled");
      onDone(result.id);
    } catch (err) {
      toast.error(apiMessage(err, "The class could not be added"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !busy && onOpenChange(v)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Add class</DialogTitle>
          <DialogDescription>Required classes belong to the lecture plan and count towards it. Extra classes never reduce the pending required lectures.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <RadioGroup value={kind} onValueChange={(v) => setKind(v === "EXTRA" ? "EXTRA" : "REQUIRED")} className="grid gap-2 sm:grid-cols-2" aria-label="Class kind">
            <Label htmlFor="ak-required" className="flex cursor-pointer items-start gap-2 rounded-md border p-3 font-normal has-[[data-state=checked]]:border-informational">
              <RadioGroupItem id="ak-required" value="REQUIRED" className="mt-0.5" />
              <span><span className="block font-medium">Required class</span><span className="text-xs text-muted-foreground">Part of the planned lectures</span></span>
            </Label>
            <Label htmlFor="ak-extra" className="flex cursor-pointer items-start gap-2 rounded-md border p-3 font-normal has-[[data-state=checked]]:border-informational">
              <RadioGroupItem id="ak-extra" value="EXTRA" className="mt-0.5" />
              <span><span className="block font-medium">Extra class</span><span className="text-xs text-muted-foreground">Held outside the plan, with a reason</span></span>
            </Label>
          </RadioGroup>

          {kind === "REQUIRED" ? (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="ac-plan">Lecture plan</Label>
                <Select value={planId} onValueChange={setPlanId}>
                  <SelectTrigger id="ac-plan" className="w-full"><SelectValue placeholder="Select a subject and section" /></SelectTrigger>
                  <SelectContent>{plans.map((p) => <SelectItem key={p.id} value={p.id}>{p.subjectCode} · Section {p.sectionName} · {p.programLabel}{p.unscheduled ? ` · ${p.unscheduled} unscheduled` : ""}</SelectItem>)}</SelectContent>
                </Select>
                {plans.length === 0 && <p className="text-xs text-muted-foreground">There is no lecture plan for this semester yet. Create one in Section Plans.</p>}
              </div>
              {classOptions && (
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium">Which required lecture?</legend>
                  <RadioGroup value={source} onValueChange={(v) => setSource(v === "NEW" ? "NEW" : "EXISTING")}>
                    <div className="flex items-center gap-2"><RadioGroupItem id="src-existing" value="EXISTING" disabled={classOptions.unscheduled.length === 0} /><Label htmlFor="src-existing" className="font-normal">A planned lecture that is not scheduled yet ({classOptions.unscheduled.length})</Label></div>
                    <div className="flex items-center gap-2"><RadioGroupItem id="src-new" value="NEW" /><Label htmlFor="src-new" className="font-normal">A new required lecture (adds to the plan)</Label></div>
                  </RadioGroup>
                </fieldset>
              )}
              {classOptions && source === "EXISTING" && (
                <div className="space-y-1.5">
                  <Label htmlFor="ac-session">Planned lecture</Label>
                  <Select value={plannedSessionId} onValueChange={setPlannedSessionId}>
                    <SelectTrigger id="ac-session" className="w-full"><SelectValue placeholder="Select a lecture" /></SelectTrigger>
                    <SelectContent>{classOptions.unscheduled.map((u) => <SelectItem key={u.id} value={u.id}>#{u.sequence} · {TYPE_LABELS[u.type]} · {u.topic}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              )}
              {classOptions && source === "NEW" && (
                <div className="space-y-3 rounded-md border p-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="ac-type">Type</Label>
                    <Select value={type} onValueChange={(v) => setType(v === "PRACTICAL" ? "PRACTICAL" : "THEORY")}>
                      <SelectTrigger id="ac-type" className="w-48"><SelectValue /></SelectTrigger>
                      <SelectContent>{LECTURE_TYPES.map((t) => <SelectItem key={t} value={t}>{TYPE_LABELS[t]}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  {structured ? (
                    <>
                      <p className="text-xs text-muted-foreground">This plan follows a teaching plan: the new lecture covers a subtopic of a topic.</p>
                      <div className="space-y-1.5">
                        <Label htmlFor="ac-topic-choice">Topic</Label>
                        <Select value={topicChoice} onValueChange={setTopicChoice}>
                          <SelectTrigger id="ac-topic-choice" className="w-full"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value={NEW_TOPIC}>New topic…</SelectItem>
                            {classOptions.topics.map((t) => <SelectItem key={t.id} value={t.id}>{t.moduleTitle ? `${t.moduleTitle} · ` : ""}{t.name}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                      {topicChoice === NEW_TOPIC && (
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div className="space-y-1.5"><Label htmlFor="ac-new-topic">New topic name</Label><Input id="ac-new-topic" value={newTopicName} onChange={(e) => setNewTopicName(e.target.value)} /></div>
                          <div className="space-y-1.5"><Label htmlFor="ac-module">Module (optional)</Label><Input id="ac-module" value={moduleTitle} onChange={(e) => setModuleTitle(e.target.value)} /></div>
                        </div>
                      )}
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-1.5"><Label htmlFor="ac-subtopic">Subtopic covered</Label><Input id="ac-subtopic" value={subtopicName} onChange={(e) => setSubtopicName(e.target.value)} /></div>
                        <div className="space-y-1.5"><Label htmlFor="ac-minutes">Estimated minutes (optional)</Label><Input id="ac-minutes" inputMode="numeric" value={subtopicMinutes} onChange={(e) => setSubtopicMinutes(e.target.value.replace(/\D/g, ""))} /></div>
                      </div>
                    </>
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
                      <div className="space-y-1.5"><Label htmlFor="ac-flat-topic">Topic</Label><Input id="ac-flat-topic" value={topic} onChange={(e) => setTopic(e.target.value)} /></div>
                      <div className="space-y-1.5"><Label htmlFor="ac-duration">Minutes (optional)</Label><Input id="ac-duration" inputMode="numeric" value={duration} onChange={(e) => setDuration(e.target.value.replace(/\D/g, ""))} /></div>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ae-subject">Subject</Label>
                <Select value={subjectId} onValueChange={(v) => { setSubjectId(v); setFacultyId(""); }}>
                  <SelectTrigger id="ae-subject" className="w-full"><SelectValue placeholder="Select subject" /></SelectTrigger>
                  <SelectContent>{subjects.map((s) => <SelectItem key={s.id} value={s.id}>{s.code} · {s.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ae-section">Section</Label>
                <Select value={sectionId} onValueChange={(v) => { setSectionId(v); setFacultyId(""); }}>
                  <SelectTrigger id="ae-section" className="w-full"><SelectValue placeholder="Select section" /></SelectTrigger>
                  <SelectContent>{sections.map((s) => <SelectItem key={s.id} value={s.id}>{s.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ae-type">Type</Label>
                <Select value={type} onValueChange={(v) => setType(v === "PRACTICAL" ? "PRACTICAL" : "THEORY")}>
                  <SelectTrigger id="ae-type" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>{LECTURE_TYPES.map((t) => <SelectItem key={t} value={t}>{TYPE_LABELS[t]}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5"><Label htmlFor="ae-topic">Topic or purpose</Label><Input id="ae-topic" value={topic} onChange={(e) => setTopic(e.target.value)} /></div>
            </div>
          )}

          {(kind === "EXTRA" || (kind === "REQUIRED" && classOptions)) && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ac-faculty">Faculty</Label>
                <Select value={facultyId} onValueChange={setFacultyId}>
                  <SelectTrigger id="ac-faculty" className="w-full"><SelectValue placeholder="Select faculty" /></SelectTrigger>
                  <SelectContent>{eligible.map((f) => <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ac-room">Room</Label>
                <Select value={roomId} onValueChange={setRoomOverride}>
                  <SelectTrigger id="ac-room" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_ROOM}>No room</SelectItem>
                    {rooms.map((r) => <SelectItem key={r.id} value={r.id}>{r.code} · {r.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ac-date">Date</Label>
                <DatePicker id="ac-date" className="w-full" value={date ? isoToDate(date) : undefined} onChange={(d) => setDate(d ? dateToIso(d) : "")} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ac-slot">Slot</Label>
                <Select value={slotId} onValueChange={setSlotId}>
                  <SelectTrigger id="ac-slot" className="w-full"><SelectValue placeholder="Select slot" /></SelectTrigger>
                  <SelectContent>{lectureSlots.map((s) => <SelectItem key={s.id} value={s.id}>{s.label ?? `Slot ${s.number}`} · {timeRange(s.startMinutes, s.endMinutes)}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 sm:col-span-2" aria-live="polite">
                {checkBody && !current && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Checking faculty, room, section and calendar…</p>}
                {current?.ok && <p className="text-sm text-success">No conflicts. This slot is free.</p>}
                {current && !current.ok && (
                  <ul className="list-disc pl-4 text-sm text-destructive">
                    {current.errors.map((e, i) => <li key={`e${i}`}>{e}</li>)}
                    {current.conflicts.map((c, i) => <li key={`c${i}`}>{c.message}</li>)}
                  </ul>
                )}
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="ac-reason">Reason{reasonRequired ? "" : " (optional)"}</Label>
                <Textarea id="ac-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={kind === "EXTRA" ? "Why this extra class is needed" : "Recorded in the change history"} />
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button>
          <Button onClick={submit} disabled={busy || !ready}>{busy && <Loader2 className="animate-spin" />} {kind === "EXTRA" ? "Add extra class" : source === "NEW" ? "Add and schedule" : "Schedule class"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
