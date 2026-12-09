"use client";

import { CheckCheck, ClipboardList, Loader2, Lock, Save } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DatePicker } from "@/components/shared/date-picker";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import { cn, formatDateTime } from "@/lib/utils";
import {
  ATTENDANCE_STATUSES,
  ATTENDED_STATUSES,
  MAX_SLOT,
  STATUS_LABELS,
  type AttendanceOptions,
  type AttendanceStatusValue,
  type SessionDetail,
  type SessionView,
} from "@/modules/attendance/shared";
import { formatDay } from "./attendance-ui";
import { ContextPicker, emptyContext, type PickedContext } from "./context-picker";

type Marks = Record<string, AttendanceStatusValue | null>;
const message = (err: unknown, fallback: string) => (err instanceof ApiClientError ? err.message : fallback);

/** Local calendar day as YYYY-MM-DD (the picker works in local time; the API stores date-only values). */
const toIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const STATUS_STYLE: Record<AttendanceStatusValue, string> = {
  PRESENT: "data-[on=true]:bg-success/15 data-[on=true]:text-success data-[on=true]:border-success/50",
  LATE: "data-[on=true]:bg-warning/15 data-[on=true]:text-warning data-[on=true]:border-warning/50",
  ABSENT: "data-[on=true]:bg-destructive/15 data-[on=true]:text-destructive data-[on=true]:border-destructive/50",
  EXCUSED: "data-[on=true]:bg-informational/15 data-[on=true]:text-informational data-[on=true]:border-informational/50",
};

export function AttendanceEntry({ options }: { options: AttendanceOptions }) {
  const [ctx, setCtx] = useState<PickedContext>(() => emptyContext(options));
  const [date, setDate] = useState<Date | undefined>(new Date());
  const [slot, setSlot] = useState("1");
  const [topic, setTopic] = useState("");
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [marks, setMarks] = useState<Marks>({});
  const [sessions, setSessions] = useState<SessionView[] | null>(null);
  const [busy, setBusy] = useState<"open" | "save" | "submit" | "correct" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [correcting, setCorrecting] = useState<{ studentId: string; name: string; current: AttendanceStatusValue } | null>(null);
  const [correction, setCorrection] = useState<{ status: AttendanceStatusValue; reason: string }>({ status: "PRESENT", reason: "" });

  const ready = ctx.academicYear && ctx.batchId && ctx.divisionId && ctx.semester && ctx.subjectId;

  const loadSessions = useCallback(async () => {
    if (!ctx.subjectId || !ctx.divisionId || !ctx.academicYear) return;
    try {
      const qs = new URLSearchParams({ subjectId: ctx.subjectId, divisionId: ctx.divisionId, academicYear: ctx.academicYear });
      setSessions((await apiRequest<{ items: SessionView[] }>(`/api/v1/attendance/sessions?${qs}`, "GET")).items);
    } catch {
      setSessions([]);
    }
  }, [ctx.subjectId, ctx.divisionId, ctx.academicYear]);

  useEffect(() => {
    if (!ctx.subjectId || !ctx.divisionId || !ctx.academicYear) return;
    const qs = new URLSearchParams({ subjectId: ctx.subjectId, divisionId: ctx.divisionId, academicYear: ctx.academicYear });
    let current = true;
    apiRequest<{ items: SessionView[] }>(`/api/v1/attendance/sessions?${qs}`, "GET")
      .then((res) => current && setSessions(res.items))
      .catch(() => current && setSessions([]));
    return () => {
      current = false;
    };
  }, [ctx.subjectId, ctx.divisionId, ctx.academicYear]);

  function show(next: SessionDetail) {
    setDetail(next);
    setMarks(Object.fromEntries(next.roster.map((r) => [r.studentId, r.status])));
  }

  async function open(id?: string) {
    setBusy("open");
    setError(null);
    try {
      let sessionId = id;
      if (!sessionId) {
        if (!date) throw new ApiClientError("Pick the date of the class", 400);
        const created = await apiRequest<SessionView>("/api/v1/attendance/sessions", "POST", {
          subjectId: ctx.subjectId,
          batchId: ctx.batchId,
          divisionId: ctx.divisionId,
          semester: Number(ctx.semester),
          academicYear: ctx.academicYear,
          date: toIso(date),
          slot: Number(slot),
          topic: topic.trim() || undefined,
        });
        sessionId = created.id;
      }
      show(await apiRequest<SessionDetail>(`/api/v1/attendance/sessions/${sessionId}`, "GET"));
      void loadSessions();
    } catch (err) {
      setError(message(err, "The session could not be opened"));
    } finally {
      setBusy(null);
    }
  }

  const payload = () => ({ marks: Object.entries(marks).flatMap(([studentId, status]) => (status ? [{ studentId, status }] : [])) });
  const unmarked = detail ? detail.roster.filter((r) => !marks[r.studentId]).length : 0;
  const tally = ATTENDANCE_STATUSES.map((s) => ({ s, n: Object.values(marks).filter((m) => m === s).length }));

  async function saveDraft() {
    if (!detail) return;
    setBusy("save");
    setError(null);
    try {
      await apiRequest(`/api/v1/attendance/sessions/${detail.session.id}/marks`, "PUT", payload());
      toast.success("Draft saved. Nothing counts until you submit.");
    } catch (err) {
      setError(message(err, "The draft could not be saved"));
    } finally {
      setBusy(null);
    }
  }

  async function submit() {
    if (!detail) return;
    setBusy("submit");
    setError(null);
    try {
      await apiRequest(`/api/v1/attendance/sessions/${detail.session.id}/submit`, "POST", payload());
      toast.success("Attendance submitted");
      setConfirmOpen(false);
      show(await apiRequest<SessionDetail>(`/api/v1/attendance/sessions/${detail.session.id}`, "GET"));
      void loadSessions();
    } catch (err) {
      setConfirmOpen(false);
      setError(message(err, "Attendance could not be submitted"));
    } finally {
      setBusy(null);
    }
  }

  async function correct() {
    if (!detail || !correcting) return;
    setBusy("correct");
    try {
      await apiRequest(`/api/v1/attendance/sessions/${detail.session.id}/corrections`, "POST", { studentId: correcting.studentId, status: correction.status, reason: correction.reason });
      toast.success("Correction recorded");
      setCorrecting(null);
      show(await apiRequest<SessionDetail>(`/api/v1/attendance/sessions/${detail.session.id}`, "GET"));
    } catch (err) {
      toast.error(message(err, "The correction could not be saved"));
    } finally {
      setBusy(null);
    }
  }

  const open_ = detail?.session.status === "OPEN";
  const editable = open_ && detail?.canMark;

  return (
    <div className="space-y-4">
      {!options.unrestricted && options.assignments.length === 0 && (
        <Alert variant="info">
          <AlertTitle>No subjects are assigned to you</AlertTitle>
          <AlertDescription>Attendance can only be recorded for subjects assigned to you. Ask your administrator or head of department to assign you a subject and division.</AlertDescription>
        </Alert>
      )}

      <section className="space-y-4 rounded-lg border bg-card p-4">
        <h2 className="text-sm font-semibold">1. Academic context</h2>
        <ContextPicker options={options} value={ctx} onChange={(next) => {
            setCtx(next);
            setDetail(null);
          }} />
        <h2 className="pt-2 text-sm font-semibold">2. Session</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="session-date">Date of class</Label>
            <DatePicker id="session-date" value={date} onChange={setDate} className="w-full" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="session-slot">Session number</Label>
            <Select value={slot} onValueChange={setSlot}>
              <SelectTrigger id="session-slot" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{Array.from({ length: MAX_SLOT }, (_, i) => <SelectItem key={i} value={String(i + 1)}>Session {i + 1}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="session-topic">Topic (optional)</Label>
            <Input id="session-topic" value={topic} maxLength={200} onChange={(e) => setTopic(e.target.value)} placeholder="What was taught" />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => open()} disabled={!ready || busy === "open"}>
            {busy === "open" ? <Loader2 className="animate-spin" /> : <ClipboardList />} Open or create session
          </Button>
          <p className="text-xs text-muted-foreground">If a session already exists for this date and number, it is opened instead of duplicated.</p>
        </div>
      </section>

      {error && (
        <Alert variant="destructive">
          <AlertTitle>Something needs attention</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {detail && (
        <section className="rounded-lg border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
            <h2 className="text-sm font-semibold">
              3. Mark attendance · {detail.session.subjectCode} · {formatDay(detail.session.date)} · Session {detail.session.slot}
            </h2>
            <StatusBadge status={open_ ? "pending" : "success"}>{open_ ? "Open (draft)" : "Submitted"}</StatusBadge>
          </div>
          {!detail.canMark && open_ && <p className="px-4 pt-3 text-sm text-muted-foreground">You can view this session but not mark it.</p>}
          {detail.roster.length === 0 ? (
            <div className="p-4">
              <EmptyState icon={ClipboardList} title="No students on the roster" description="Students appear here when they are active in this division and allocated this subject for the semester. Allocate subjects under Academic Records." />
            </div>
          ) : (
            <>
              {editable && (
                <div className="flex flex-wrap items-center gap-2 px-4 pt-3">
                  <Button variant="outline" size="sm" onClick={() => setMarks(Object.fromEntries(detail.roster.map((r) => [r.studentId, "PRESENT"])))}>
                    <CheckCheck /> Mark everyone present
                  </Button>
                  <span className="text-xs text-muted-foreground">Then change the exceptions. {unmarked > 0 ? `${unmarked} student(s) not marked yet.` : "Everyone is marked."}</span>
                </div>
              )}
              <Table>
                <TableHeader>
                  <TableRow><TableHead>Student</TableHead><TableHead>{editable ? "Status" : "Recorded status"}</TableHead>{!open_ && detail.canCorrect && <TableHead className="w-24" />}</TableRow>
                </TableHeader>
                <TableBody>
                  {detail.roster.map((r) => {
                    const current = marks[r.studentId] ?? null;
                    return (
                      <TableRow key={r.studentId}>
                        <TableCell className="max-w-64">
                          <div className="truncate">{r.name}</div>
                          <div className="truncate font-mono text-xs text-muted-foreground">{r.institutionalId ?? "—"}</div>
                        </TableCell>
                        <TableCell>
                          {editable ? (
                            <div role="group" aria-label={`Status for ${r.name}`} className="flex flex-wrap gap-1">
                              {ATTENDANCE_STATUSES.map((s) => (
                                <button
                                  key={s}
                                  type="button"
                                  data-on={current === s}
                                  aria-pressed={current === s}
                                  onClick={() => setMarks((m) => ({ ...m, [r.studentId]: s }))}
                                  className={cn("rounded-md border px-2.5 py-1 text-xs font-medium text-muted-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring", STATUS_STYLE[s])}
                                >
                                  {STATUS_LABELS[s]}
                                </button>
                              ))}
                            </div>
                          ) : current ? (
                            <span>{STATUS_LABELS[current]}{ATTENDED_STATUSES.includes(current) ? "" : " (not counted as attended)"}</span>
                          ) : (
                            <span className="text-muted-foreground">Not marked</span>
                          )}
                        </TableCell>
                        {!open_ && detail.canCorrect && (
                          <TableCell className="text-right">
                            <Button variant="ghost" size="sm" disabled={!current} onClick={() => { if (current) { setCorrecting({ studentId: r.studentId, name: r.name, current }); setCorrection({ status: current, reason: "" }); } }}>
                              Correct
                            </Button>
                          </TableCell>
                        )}
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
              {editable && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3">
                  <p className="text-xs text-muted-foreground">{tally.map(({ s, n }) => `${STATUS_LABELS[s]} ${n}`).join(" · ")}</p>
                  <div className="flex gap-2">
                    <Button variant="outline" onClick={saveDraft} disabled={busy !== null}>
                      {busy === "save" ? <Loader2 className="animate-spin" /> : <Save />} Save draft
                    </Button>
                    <Button onClick={() => setConfirmOpen(true)} disabled={busy !== null || unmarked > 0}>
                      <Lock /> Review and submit
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
          {detail.corrections.length > 0 && (
            <div className="border-t">
              <h3 className="px-4 pt-3 text-sm font-semibold">Correction history</h3>
              <Table>
                <TableHeader><TableRow><TableHead>Student</TableHead><TableHead>Change</TableHead><TableHead>Reason</TableHead><TableHead>By</TableHead><TableHead>When</TableHead></TableRow></TableHeader>
                <TableBody>
                  {detail.corrections.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell>{c.studentName}</TableCell>
                      <TableCell>{c.fromStatus ? STATUS_LABELS[c.fromStatus] : "—"} → {STATUS_LABELS[c.toStatus]}</TableCell>
                      <TableCell className="max-w-64 truncate" title={c.reason}>{c.reason}</TableCell>
                      <TableCell>{c.correctedBy}</TableCell>
                      <TableCell>{formatDateTime(c.createdAt)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </section>
      )}

      {ready && sessions && (
        <section className="rounded-lg border bg-card">
          <h2 className="border-b px-4 py-2.5 text-sm font-semibold">Sessions for this subject and division</h2>
          <Table>
            <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Session</TableHead><TableHead>Topic</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Present / recorded</TableHead><TableHead className="w-20" /></TableRow></TableHeader>
            <TableBody>
              {sessions.map((s) => (
                <TableRow key={s.id}>
                  <TableCell>{formatDay(s.date)}</TableCell>
                  <TableCell>{s.slot}</TableCell>
                  <TableCell className="max-w-48 truncate">{s.topic ?? "—"}</TableCell>
                  <TableCell><StatusBadge status={s.status === "OPEN" ? "pending" : "success"}>{s.status === "OPEN" ? "Open" : "Submitted"}</StatusBadge></TableCell>
                  <TableCell className="text-right tabular-nums">{s.present} / {s.records}</TableCell>
                  <TableCell className="text-right"><Button variant="ghost" size="sm" onClick={() => open(s.id)}>Open</Button></TableCell>
                </TableRow>
              ))}
              {sessions.length === 0 && <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground">No sessions yet for this selection.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </section>
      )}

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Submit attendance?"
        confirmLabel="Submit attendance"
        pending={busy === "submit"}
        onConfirm={submit}
        description="Submitting makes this session count towards attendance percentages and eligibility. Afterwards you can only change a record through a correction, which keeps the original status and your reason."
      >
        <p className="text-sm">{tally.map(({ s, n }) => `${STATUS_LABELS[s]}: ${n}`).join(" · ")}</p>
      </ConfirmDialog>

      <Dialog open={!!correcting} onOpenChange={(v) => !v && busy !== "correct" && setCorrecting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Correct attendance</DialogTitle>
            <DialogDescription>{correcting?.name}: currently {correcting ? STATUS_LABELS[correcting.current] : ""}. The original status stays in the history.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="correction-status">New status</Label>
              <Select value={correction.status} onValueChange={(v) => setCorrection((c) => ({ ...c, status: v as AttendanceStatusValue }))}>
                <SelectTrigger id="correction-status" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{ATTENDANCE_STATUSES.map((s) => <SelectItem key={s} value={s}>{STATUS_LABELS[s]}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="correction-reason">Reason (required)</Label>
              <Textarea id="correction-reason" value={correction.reason} maxLength={500} onChange={(e) => setCorrection((c) => ({ ...c, reason: e.target.value }))} placeholder="Why is this being corrected?" />
              {correction.reason.trim().length > 0 && correction.reason.trim().length < 5 && <p className="text-xs text-destructive">Give a reason of at least 5 characters.</p>}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCorrecting(null)} disabled={busy === "correct"}>Cancel</Button>
            <Button onClick={correct} disabled={busy === "correct" || correction.reason.trim().length < 5 || correction.status === correcting?.current}>
              {busy === "correct" && <Loader2 className="animate-spin" />} Save correction
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
