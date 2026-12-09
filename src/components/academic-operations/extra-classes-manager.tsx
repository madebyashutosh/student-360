"use client";

import { Loader2, MoreHorizontal, Plus, Repeat } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { DatePicker } from "@/components/shared/date-picker";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest } from "@/lib/api/client";
import { LECTURE_TYPES, TYPE_LABELS, timeRange, type CalendarSummary, type FilterOptions, type LectureView, type PlanDetail, type PlanSummary, type SlotView } from "@/modules/academic-operations/shared";
import { useEligibleFaculty } from "./use-eligible-faculty";
import { ExtraTag, LectureStatusBadge, Section, TypeTag, apiMessage, dateToIso, formatDay, isoToDate } from "./ops-ui";

const base = "/api/v1/academic-operations";
const NO_ROOM = "__none__";

interface Props {
  lectures: LectureView[];
  calendar: CalendarSummary;
  slots: SlotView[];
  options: Pick<FilterOptions, "batches" | "divisions" | "subjects" | "rooms"> & Partial<Pick<FilterOptions, "faculty">>;
  plans: PlanSummary[];
}

export function ExtraClassesManager({ lectures, calendar, slots, options, plans }: Props) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [converting, setConverting] = useState<LectureView | null>(null);

  const subjects = options.subjects.filter((s) => s.departmentId === calendar.departmentId && s.semester === calendar.semester);
  const batchIds = new Set(options.batches.filter((b) => b.departmentId === calendar.departmentId).map((b) => b.id));
  const divisions = options.divisions.filter((d) => batchIds.has(d.batchId));
  const batchName = (id: string) => options.batches.find((b) => b.id === id)?.name ?? "";

  return (
    <Section
      title={`Extra classes (${lectures.length})`}
      actions={<Button size="sm" onClick={() => setCreating(true)}><Plus /> Add extra class</Button>}
    >
      {lectures.length === 0 ? (
        <div className="p-4"><EmptyState icon={Repeat} title="No extra classes" description="Extra classes are held outside the plan. Convert one to count it towards a planned session." /></div>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Time</TableHead>
                <TableHead>Subject</TableHead>
                <TableHead>Division</TableHead>
                <TableHead>Faculty</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-12 text-right"><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {lectures.map((l) => (
                <TableRow key={l.id}>
                  <TableCell className="whitespace-nowrap text-xs">{formatDay(l.date)}</TableCell>
                  <TableCell className="font-mono text-xs">{timeRange(l.startMinutes, l.endMinutes)}</TableCell>
                  <TableCell className="max-w-56 truncate"><span className="font-mono text-xs">{l.subjectCode}</span> <TypeTag type={l.type} /> <ExtraTag /> {l.topic}</TableCell>
                  <TableCell className="whitespace-nowrap">{l.batchName} {l.divisionName}</TableCell>
                  <TableCell className="max-w-40 truncate">{l.facultyName}</TableCell>
                  <TableCell className="max-w-48 truncate text-muted-foreground">{l.extraReason ?? "—"}</TableCell>
                  <TableCell><LectureStatusBadge status={l.status} /></TableCell>
                  <TableCell className="text-right">
                    {(l.status === "SCHEDULED" || l.status === "COMPLETED") && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-xs" aria-label="Extra class actions"><MoreHorizontal /></Button></DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => setConverting(l)}>Count as a planned session</DropdownMenuItem>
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
      <CreateDialog
        key={`create-${creating}`}
        open={creating}
        onClose={() => setCreating(false)}
        onDone={() => { setCreating(false); router.refresh(); }}
        calendar={calendar}
        slots={slots}
        subjects={subjects}
        divisions={divisions.map((d) => ({ id: d.id, label: `${batchName(d.batchId)} ${d.name}` }))}
        rooms={options.rooms.filter((r) => r.isActive)}
      />
      <ConvertDialog lecture={converting} plans={plans} onClose={() => setConverting(null)} onDone={() => { setConverting(null); router.refresh(); }} />
    </Section>
  );
}

interface CreateProps {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
  calendar: CalendarSummary;
  slots: SlotView[];
  subjects: FilterOptions["subjects"];
  divisions: { id: string; label: string }[];
  rooms: FilterOptions["rooms"];
}

function CreateDialog({ open, onClose, onDone, calendar, slots, subjects, divisions, rooms }: CreateProps) {
  const [busy, setBusy] = useState(false);
  const [subjectId, setSubjectId] = useState("");
  const [divisionId, setDivisionId] = useState("");
  const [type, setType] = useState<(typeof LECTURE_TYPES)[number]>("THEORY");
  const [topic, setTopic] = useState("");
  const [facultyId, setFacultyId] = useState("");
  const [date, setDate] = useState("");
  const [slotId, setSlotId] = useState("");
  const [roomId, setRoomId] = useState(NO_ROOM);
  const [reason, setReason] = useState("");
  const { faculty, loading: loadingFaculty } = useEligibleFaculty({ subjectId, divisionId, academicYear: calendar.academicYear });
  const valid = subjectId && divisionId && facultyId && date && slotId && topic.trim().length >= 2 && reason.trim().length >= 3;

  async function submit() {
    setBusy(true);
    try {
      await apiRequest(`${base}/lectures`, "POST", {
        subjectId,
        divisionId,
        academicYear: calendar.academicYear,
        type,
        topic,
        facultyId,
        date,
        slotId,
        roomId: roomId === NO_ROOM ? null : roomId,
        reason,
      });
      toast.success("Extra class scheduled");
      onDone();
    } catch (err) {
      toast.error(apiMessage(err, "The extra class could not be scheduled"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && !busy && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Add extra class</DialogTitle>
          <DialogDescription>{calendar.departmentName} · {calendar.academicYear} · Semester {calendar.semester}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="ex-subject">Subject</Label>
            <Select value={subjectId} onValueChange={(v) => { setSubjectId(v); setFacultyId(""); }}>
              <SelectTrigger id="ex-subject" className="w-full"><SelectValue placeholder="Select subject" /></SelectTrigger>
              <SelectContent>{subjects.map((s) => <SelectItem key={s.id} value={s.id}>{s.code} · {s.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ex-division">Division</Label>
            <Select value={divisionId} onValueChange={(v) => { setDivisionId(v); setFacultyId(""); }}>
              <SelectTrigger id="ex-division" className="w-full"><SelectValue placeholder="Select division" /></SelectTrigger>
              <SelectContent>{divisions.map((d) => <SelectItem key={d.id} value={d.id}>{d.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ex-type">Type</Label>
            <Select value={type} onValueChange={(v) => setType(LECTURE_TYPES.find((t) => t === v) ?? "THEORY")}>
              <SelectTrigger id="ex-type" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{LECTURE_TYPES.map((t) => <SelectItem key={t} value={t}>{TYPE_LABELS[t]}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ex-faculty">Faculty</Label>
            <Select value={facultyId} onValueChange={setFacultyId}>
              <SelectTrigger id="ex-faculty" className="w-full" disabled={!subjectId || !divisionId}><SelectValue placeholder={!subjectId || !divisionId ? "Select subject and division first" : loadingFaculty ? "Loading…" : faculty.length ? "Select faculty" : "No faculty assigned"} /></SelectTrigger>
              <SelectContent>{faculty.map((f) => <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>)}</SelectContent>
            </Select>
            {subjectId && divisionId && !loadingFaculty && faculty.length === 0 && <p className="text-xs text-muted-foreground">Only faculty assigned to this subject and division can be selected. Assign them in Attendance first.</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ex-date">Date</Label>
            <DatePicker id="ex-date" className="w-full" value={date ? isoToDate(date) : undefined} onChange={(d) => setDate(d ? dateToIso(d) : "")} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ex-slot">Slot</Label>
            <Select value={slotId} onValueChange={setSlotId}>
              <SelectTrigger id="ex-slot" className="w-full"><SelectValue placeholder="Select slot" /></SelectTrigger>
              <SelectContent>{slots.map((s) => <SelectItem key={s.id} value={s.id}>#{s.number} · {timeRange(s.startMinutes, s.endMinutes)}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="ex-room">Room</Label>
            <Select value={roomId} onValueChange={setRoomId}>
              <SelectTrigger id="ex-room" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_ROOM}>No room</SelectItem>
                {rooms.map((r) => <SelectItem key={r.id} value={r.id}>{r.code} · {r.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="ex-topic">Topic or purpose</Label>
            <Input id="ex-topic" value={topic} onChange={(e) => setTopic(e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="ex-reason">Reason</Label>
            <Textarea id="ex-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Recorded in the change history" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Back</Button>
          <Button onClick={submit} disabled={busy || !valid}>{busy && <Loader2 className="animate-spin" />} Schedule extra class</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ConvertDialog({ lecture, plans, onClose, onDone }: { lecture: LectureView | null; plans: PlanSummary[]; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={!!lecture} onOpenChange={(v) => !v && !busy && onClose()}>
      <DialogContent className="sm:max-w-lg">
        {lecture && <ConvertForm key={lecture.id} lecture={lecture} plans={plans} busy={busy} setBusy={setBusy} onClose={onClose} onDone={onDone} />}
      </DialogContent>
    </Dialog>
  );
}

interface ConvertFormProps {
  lecture: LectureView;
  plans: PlanSummary[];
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onClose: () => void;
  onDone: () => void;
}

function ConvertForm({ lecture, plans, busy, setBusy, onClose, onDone }: ConvertFormProps) {
  const plan = plans.find((p) => p.subjectId === lecture.subjectId && p.divisionId === lecture.divisionId && p.academicYear === lecture.academicYear);
  const [sessions, setSessions] = useState<PlanDetail["sessions"] | null>(plan ? null : []);
  const [plannedSessionId, setPlannedSessionId] = useState("");
  const [reason, setReason] = useState("");
  const planId = plan?.id;

  useEffect(() => {
    if (!planId) return;
    let live = true;
    apiRequest<PlanDetail>(`${base}/plans/${planId}`, "GET")
      .then((d) => live && setSessions(d.sessions))
      .catch((err) => {
        if (!live) return;
        setSessions([]);
        toast.error(apiMessage(err, "The plan could not be loaded"));
      });
    return () => {
      live = false;
    };
  }, [planId]);

  const loading = sessions === null;
  // Only topics of the same type without a live lecture can take an extra class.
  const eligible = (sessions ?? []).filter((s) => s.type === lecture.type && !s.lecture);

  async function submit() {
    setBusy(true);
    try {
      await apiRequest(`${base}/lectures/${lecture.id}/convert`, "POST", { plannedSessionId, reason });
      toast.success("Extra class now counts towards the plan");
      onDone();
    } catch (err) {
      toast.error(apiMessage(err, "The extra class could not be converted"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Count as a planned session</DialogTitle>
        <DialogDescription>{lecture.subjectCode} · {lecture.divisionName} · {formatDay(lecture.date)}</DialogDescription>
      </DialogHeader>
      <div className="space-y-3">
        {!plan ? (
          <p className="text-sm text-muted-foreground">There is no lecture plan for this subject and division.</p>
        ) : (
          <div className="space-y-1.5">
            <Label htmlFor="cv-session">Planned session</Label>
            <Select value={plannedSessionId} onValueChange={setPlannedSessionId} disabled={loading}>
              <SelectTrigger id="cv-session" className="w-full"><SelectValue placeholder={loading ? "Loading…" : eligible.length ? "Select a planned session" : "No open sessions of this type"} /></SelectTrigger>
              <SelectContent>{eligible.map((s) => <SelectItem key={s.id} value={s.id}>#{s.sequence} · {s.topic}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="cv-reason">Reason</Label>
          <Textarea id="cv-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Recorded in the change history" />
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={busy}>Back</Button>
        <Button onClick={submit} disabled={busy || !plannedSessionId || reason.trim().length < 3}>{busy && <Loader2 className="animate-spin" />} Convert</Button>
      </DialogFooter>
    </>
  );
}
