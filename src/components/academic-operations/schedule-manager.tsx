"use client";

import { CalendarClock, Loader2, MoreHorizontal, Wand2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { DatePicker } from "@/components/shared/date-picker";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest } from "@/lib/api/client";
import {
  CANCEL_RESOLUTIONS,
  CANCEL_RESOLUTION_LABELS,
  timeRange,
  type CancelResolution,
  type ChangePreview,
  type LectureView,
  type PlanSummary,
  type RoomView,
  type SlotView,
} from "@/modules/academic-operations/shared";
import { ChangePreviewPanel } from "./change-preview";
import { useEligibleFaculty } from "./use-eligible-faculty";
import { ExtraTag, LectureStatusBadge, Section, TypeTag, apiMessage, dateToIso, formatDay, isoToDate, parseSessionLines } from "./ops-ui";

const base = "/api/v1/academic-operations";
const NO_ROOM = "__none__";
const MAX_ROWS = 200;

type Action = { kind: "reschedule" | "cancel" | "reassign" | "status"; lecture: LectureView };
type Suggestion = { date: string; slotId: string; startMinutes: number; endMinutes: number } | null;

interface Props {
  lectures: LectureView[];
  slots: SlotView[];
  rooms: RoomView[];
  faculty: { id: string; name: string }[];
  plans: PlanSummary[];
}

export function ScheduleManager({ lectures, slots, rooms, plans }: Props) {
  const router = useRouter();
  const [action, setAction] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState("");
  const [date, setDate] = useState("");
  const [slotId, setSlotId] = useState("");
  const [roomId, setRoomId] = useState(NO_ROOM);
  const [facultyId, setFacultyId] = useState("");
  const [resolution, setResolution] = useState<CancelResolution>("LEAVE");
  const [loaded, setLoaded] = useState<{ key: string; data: ChangePreview } | null>(null);
  const reassigning = action?.kind === "reassign" ? action.lecture : null;
  const { faculty: eligible } = useEligibleFaculty(reassigning ? { subjectId: reassigning.subjectId, sectionId: reassigning.sectionId, academicYear: reassigning.academicYear } : null);
  const faculty = eligible.filter((f) => f.id !== reassigning?.facultyId);

  function open(next: Action) {
    const l = next.lecture;
    setAction(next);
    setReason("");
    setDate(l.date);
    setSlotId(l.slotId);
    setRoomId(l.roomId ?? NO_ROOM);
    setFacultyId(l.facultyId);
    setResolution("LEAVE");
  }
  const close = () => !busy && setAction(null);
  const previewKey = action?.kind === "cancel" && resolution !== "LEAVE" ? `${action.lecture.id}:${resolution}` : null;
  const preview = previewKey && loaded?.key === previewKey ? loaded.data : null;
  const previewing = previewKey !== null && preview === null;

  // Cancel dry-run: re-run whenever the chosen resolution changes.
  useEffect(() => {
    if (action?.kind !== "cancel" || resolution === "LEAVE") return;
    let live = true;
    const key = `${action.lecture.id}:${resolution}`;
    apiRequest<ChangePreview>(`${base}/lectures/${action.lecture.id}/cancel?resolution=${resolution}`, "GET")
      .then((p) => live && setLoaded({ key, data: p }))
      .catch((err) => live && toast.error(apiMessage(err, "The preview could not be loaded")));
    return () => {
      live = false;
    };
  }, [action, resolution]);

  async function submit() {
    if (!action) return;
    const id = action.lecture.id;
    setBusy(true);
    try {
      if (action.kind === "reschedule") {
        await apiRequest(`${base}/lectures/${id}/reschedule`, "POST", { date, slotId, roomId: roomId === NO_ROOM ? null : roomId, reason });
        toast.success("Lecture rescheduled");
      } else if (action.kind === "cancel") {
        await apiRequest(`${base}/lectures/${id}/cancel`, "POST", { reason, resolution });
        toast.success("Lecture cancelled");
      } else if (action.kind === "reassign") {
        await apiRequest(`${base}/lectures/${id}/reassign`, "POST", { facultyId, reason });
        toast.success("Faculty changed");
      } else {
        await apiRequest(`${base}/lectures/${id}/status`, "POST", { status: action.lecture.status === "NOT_CONDUCTED" ? "SCHEDULED" : "NOT_CONDUCTED", reason });
        toast.success("Status updated");
      }
      setAction(null);
      router.refresh();
    } catch (err) {
      toast.error(apiMessage(err, "The change could not be applied"));
    } finally {
      setBusy(false);
    }
  }

  async function suggest() {
    if (!action) return;
    try {
      const found = await apiRequest<Suggestion>(`${base}/lectures/${action.lecture.id}/suggest`, "GET");
      if (!found) return toast.info("No free slot was found for this lecture");
      setDate(found.date);
      setSlotId(found.slotId);
      toast.success(`Suggested ${formatDay(found.date)}, ${timeRange(found.startMinutes, found.endMinutes)}`);
    } catch (err) {
      toast.error(apiMessage(err, "No suggestion could be made"));
    }
  }

  const titles = { reschedule: "Reschedule lecture", cancel: "Cancel lecture", reassign: "Change faculty", status: action?.lecture.status === "NOT_CONDUCTED" ? "Restore to scheduled" : "Mark as not conducted" } as const;
  const lectureLabel = action ? `${action.lecture.subjectCode} ${action.lecture.type === "THEORY" ? "T" : "P"} · ${action.lecture.sectionName} · ${formatDay(action.lecture.date)} ${timeRange(action.lecture.startMinutes, action.lecture.endMinutes)}` : "";
  const reasonOk = reason.trim().length >= 3;
  const canSubmit = reasonOk && (action?.kind !== "reschedule" || (!!date && !!slotId)) && (action?.kind !== "reassign" || (!!facultyId && facultyId !== action.lecture.facultyId));

  return (
    <div className="space-y-4">
      <Section title={`Lectures${lectures.length > MAX_ROWS ? ` (first ${MAX_ROWS} of ${lectures.length})` : ` (${lectures.length})`}`}>
        {lectures.length === 0 ? (
          <div className="p-4"><EmptyState icon={CalendarClock} title="No lectures match" description="Adjust the filters, or publish a timetable first." /></div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Time</TableHead>
                  <TableHead>Subject</TableHead>
                  <TableHead>Section</TableHead>
                  <TableHead>Faculty</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-12 text-right"><span className="sr-only">Actions</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lectures.slice(0, MAX_ROWS).map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="whitespace-nowrap text-xs">{formatDay(l.date)}{l.rescheduleCount > 0 && <span className="text-muted-foreground"> · moved {l.rescheduleCount}×</span>}</TableCell>
                    <TableCell className="font-mono text-xs">{timeRange(l.startMinutes, l.endMinutes)}</TableCell>
                    <TableCell className="max-w-56 truncate"><span className="font-mono text-xs">{l.subjectCode}</span> <TypeTag type={l.type} /> {l.kind === "EXTRA" && <ExtraTag />} {l.topic}</TableCell>
                    <TableCell className="whitespace-nowrap">{l.sectionName}</TableCell>
                    <TableCell className="max-w-40 truncate">{l.facultyName}</TableCell>
                    <TableCell><LectureStatusBadge status={l.status} /></TableCell>
                    <TableCell className="text-right">
                      {(l.status === "SCHEDULED" || l.status === "NOT_CONDUCTED") && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-xs" aria-label="Lecture actions"><MoreHorizontal /></Button></DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            {l.status === "SCHEDULED" && <DropdownMenuItem onSelect={() => open({ kind: "reschedule", lecture: l })}>Reschedule</DropdownMenuItem>}
                            {l.status === "SCHEDULED" && <DropdownMenuItem onSelect={() => open({ kind: "cancel", lecture: l })}>Cancel lecture</DropdownMenuItem>}
                            <DropdownMenuItem onSelect={() => open({ kind: "reassign", lecture: l })}>Change faculty</DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onSelect={() => open({ kind: "status", lecture: l })}>{l.status === "NOT_CONDUCTED" ? "Restore to scheduled" : "Mark as not conducted"}</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Section>

      <PlanChanges plans={plans} />

      <Dialog open={!!action} onOpenChange={(v) => !v && close()}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{action ? titles[action.kind] : ""}</DialogTitle>
            <DialogDescription>{lectureLabel}</DialogDescription>
          </DialogHeader>
          {action && (
            <div className="space-y-3">
              {action.kind === "reschedule" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="rs-date">New date</Label>
                    <DatePicker id="rs-date" className="w-full" value={date ? isoToDate(date) : undefined} onChange={(d) => setDate(d ? dateToIso(d) : "")} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="rs-slot">Slot</Label>
                    <Select value={slotId} onValueChange={setSlotId}>
                      <SelectTrigger id="rs-slot" className="w-full"><SelectValue placeholder="Select slot" /></SelectTrigger>
                      <SelectContent>{slots.map((s) => <SelectItem key={s.id} value={s.id}>#{s.number} · {timeRange(s.startMinutes, s.endMinutes)}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="rs-room">Room</Label>
                    <Select value={roomId} onValueChange={setRoomId}>
                      <SelectTrigger id="rs-room" className="w-full"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NO_ROOM}>No room</SelectItem>
                        {rooms.filter((r) => r.isActive).map((r) => <SelectItem key={r.id} value={r.id}>{r.code} · {r.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex items-end"><Button type="button" variant="outline" onClick={suggest}><Wand2 /> Suggest a slot</Button></div>
                </div>
              )}
              {action.kind === "reassign" && (
                <div className="space-y-1.5">
                  <Label htmlFor="ra-faculty">Faculty</Label>
                  <Select value={facultyId} onValueChange={setFacultyId}>
                    <SelectTrigger id="ra-faculty" className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>{faculty.map((f) => <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              )}
              {action.kind === "cancel" && (
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium">What happens to the lost coverage?</legend>
                  <RadioGroup value={resolution} onValueChange={(v) => setResolution(CANCEL_RESOLUTIONS.find((r) => r === v) ?? "LEAVE")}>
                    {CANCEL_RESOLUTIONS.map((r) => (
                      <div key={r} className="flex items-center gap-2">
                        <RadioGroupItem id={`cr-${r}`} value={r} />
                        <Label htmlFor={`cr-${r}`} className="font-normal">{CANCEL_RESOLUTION_LABELS[r]}</Label>
                      </div>
                    ))}
                  </RadioGroup>
                  {previewing && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Calculating affected sessions…</p>}
                  {preview && <ChangePreviewPanel preview={preview} />}
                </fieldset>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="act-reason">Reason</Label>
                <Textarea id="act-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Recorded in the change history" />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={close} disabled={busy}>Back</Button>
            <Button variant={action?.kind === "cancel" ? "destructive" : "default"} onClick={submit} disabled={busy || !canSubmit}>
              {busy && <Loader2 className="animate-spin" />} {action ? titles[action.kind] : "Apply"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Add required classes to a plan, or shift its remaining sessions, always after a dry-run preview. */
function PlanChanges({ plans }: { plans: PlanSummary[] }) {
  const router = useRouter();
  const [planId, setPlanId] = useState("");
  const [text, setText] = useState("");
  const [allowShift, setAllowShift] = useState(false);
  const [preview, setPreview] = useState<{ source: "add" | "shift"; data: ChangePreview } | null>(null);
  const [busy, setBusy] = useState(false);
  const sessions = parseSessionLines(text, "THEORY");

  async function run(kind: "add" | "shift", apply: boolean) {
    setBusy(true);
    try {
      const path = `${base}/plans/${planId}/${kind === "add" ? "add-classes" : "shift"}`;
      const data = await apiRequest<ChangePreview>(path, "POST", kind === "add" ? { sessions, allowShift, preview: !apply } : { apply });
      if (apply) {
        toast.success(kind === "add" ? "Classes added and the schedule updated" : "Schedule shifted");
        setPreview(null);
        setText("");
        router.refresh();
      } else {
        setPreview({ source: kind, data });
      }
    } catch (err) {
      toast.error(apiMessage(err, "The change could not be completed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title="Add classes and shift schedule">
      <div className="space-y-3 p-4">
        <p className="text-sm text-muted-foreground">Add extra required sessions to a plan, or shift pending sessions to close gaps left by cancellations. You always see the affected sessions before anything changes.</p>
        <div className="grid gap-3 lg:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="pc-plan">Plan</Label>
            <Select value={planId} onValueChange={(v) => { setPlanId(v); setPreview(null); }}>
              <SelectTrigger id="pc-plan" className="w-full"><SelectValue placeholder="Select a plan" /></SelectTrigger>
              <SelectContent>{plans.map((p) => <SelectItem key={p.id} value={p.id}>{p.subjectCode} · Section {p.sectionName} · {p.programLabel} · Sem {p.semester}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="flex items-end gap-2">
            <Button variant="outline" disabled={!planId || busy} onClick={() => run("shift", false)}>Preview shift</Button>
            {preview?.source === "shift" && <Button disabled={busy} onClick={() => run("shift", true)}>{busy && <Loader2 className="animate-spin" />} Apply shift</Button>}
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pc-sessions">New required sessions (one per line, “T:” or “P:” prefix)</Label>
          <Textarea id="pc-sessions" rows={3} value={text} onChange={(e) => { setText(e.target.value); setPreview(null); }} placeholder="T: Revision of unit 2" />
        </div>
        <div className="flex items-center gap-2">
          <Switch id="pc-shift" checked={allowShift} onCheckedChange={(v) => { setAllowShift(v); setPreview(null); }} />
          <Label htmlFor="pc-shift" className="font-normal">Allow later sessions to move to make room</Label>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" disabled={!planId || sessions.length === 0 || busy} onClick={() => run("add", false)}>Preview added classes</Button>
          {preview?.source === "add" && <Button disabled={busy} onClick={() => run("add", true)}>{busy && <Loader2 className="animate-spin" />} Apply and publish</Button>}
        </div>
        {preview && <ChangePreviewPanel preview={preview.data} />}
      </div>
    </Section>
  );
}
