"use client";

import { CheckCheck, CircleCheck, CircleOff, Pencil, Loader2, Save, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import { ATTENDED_STATUSES, STATUS_LABELS, type AttendanceStatusValue, type RosterEntry } from "@/modules/attendance/shared";

type Marks = Record<string, AttendanceStatusValue | null>;
const attended = (s: AttendanceStatusValue | null) => s !== null && ATTENDED_STATUSES.includes(s);

/**
 * The student list for one scheduled class. The class is fixed by the page; this component only chooses
 * present or absent for each student, saves a draft or submits. Submitting asks for a second click in place.
 */
export function MarkSheet({ lectureId, roster, canMark, canEdit, submitted, note }: { lectureId: string; roster: RosterEntry[]; canMark: boolean; canEdit: boolean; submitted: boolean; note: string | null }) {
  const router = useRouter();
  const [marks, setMarks] = useState<Marks>(() => Object.fromEntries(roster.map((r) => [r.studentId, r.status])));
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<"draft" | "submit" | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justSubmitted, setJustSubmitted] = useState(false);
  const [editing, setEditing] = useState(false);
  const [reason, setReason] = useState("");

  const present = roster.filter((r) => attended(marks[r.studentId])).length;
  const absent = roster.filter((r) => marks[r.studentId] === "ABSENT" || marks[r.studentId] === "EXCUSED").length;
  const unmarked = roster.length - present - absent;
  const locked = editing ? false : !canMark || submitted || justSubmitted;
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? roster.filter((r) => r.name.toLowerCase().includes(q) || (r.institutionalId ?? "").toLowerCase().includes(q)) : roster;
  }, [roster, query]);

  // Statuses as last saved, so an edit sends only what changed.
  const saved = useMemo(() => Object.fromEntries(roster.map((r) => [r.studentId, r.status])), [roster]);
  const changes = roster.flatMap((r) => (marks[r.studentId] && marks[r.studentId] !== saved[r.studentId] ? [{ studentId: r.studentId, status: marks[r.studentId] as AttendanceStatusValue }] : []));
  const setAll = (status: AttendanceStatusValue) => {
    setConfirming(false);
    setMarks(Object.fromEntries(roster.map((r) => [r.studentId, status])));
  };

  async function saveEdit() {
    setBusy("submit");
    setError(null);
    try {
      await apiRequest(`/api/v1/attendance/lectures/${lectureId}/correct`, "POST", { changes, reason });
      toast.success(`${changes.length} ${changes.length === 1 ? "change" : "changes"} saved and recorded.`);
      setEditing(false);
      setReason("");
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not save. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  const set = (id: string, status: AttendanceStatusValue) => {
    setConfirming(false);
    setMarks((m) => ({ ...m, [id]: status }));
  };
  const payload = () => ({ marks: roster.flatMap((r) => (marks[r.studentId] ? [{ studentId: r.studentId, status: marks[r.studentId] as AttendanceStatusValue }] : [])) });

  async function send(kind: "draft" | "submit") {
    setBusy(kind);
    setError(null);
    try {
      await apiRequest(`/api/v1/attendance/lectures/${lectureId}/${kind}`, "POST", payload());
      if (kind === "submit") {
        setJustSubmitted(true);
        router.refresh();
      } else toast.success("Draft saved. You can finish it later.");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not save. Please try again.");
    } finally {
      setBusy(null);
      setConfirming(false);
    }
  }

  if (justSubmitted) {
    return (
      <div role="status" className="space-y-4 rounded-lg border border-border bg-muted/40 p-5">
        <p className="flex items-center gap-2 text-base font-semibold"><CircleCheck aria-hidden className="size-5 text-muted-foreground" />Attendance submitted</p>
        <p className="text-sm">{present} present and {absent} absent out of {roster.length} students. It is now part of the permanent record.</p>
        <Link href="/attendance" className={cn(buttonVariants({ size: "lg" }), "h-11")}>Back to calendar</Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {note && <Alert variant="info"><AlertTitle>{submitted ? "Already submitted" : "Attendance is not open"}</AlertTitle><AlertDescription>{note}</AlertDescription></Alert>}
      {roster.length === 0 ? (
        <Alert variant="warning"><AlertTitle>No students on this list</AlertTitle><AlertDescription>Students appear once the subject is allocated to them. Ask your department office.</AlertDescription></Alert>
      ) : (
        <>
          <div className="sticky top-0 z-10 -mx-1 flex flex-wrap items-center gap-3 border-b bg-background/95 px-1 py-3 backdrop-blur-sm">
            <p className="text-sm tabular-nums" aria-live="polite">
              <span className="font-semibold">{present} present</span> · <span className="font-semibold">{absent} absent</span>
              {unmarked > 0 && <span className="text-muted-foreground"> · {unmarked} not marked</span>}
            </p>
            <div className="relative ml-auto w-full sm:w-64">
              <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input aria-label="Search students by name or ID" placeholder="Search name or ID" value={query} onChange={(e) => setQuery(e.target.value)} className="h-10 pl-8" />
            </div>
            {!locked && (
              <>
                <Button type="button" variant="outline" className="h-10" onClick={() => setAll("PRESENT")}><CheckCheck aria-hidden />Mark all present</Button>
                <Button type="button" variant="outline" className="h-10" onClick={() => setAll("ABSENT")}><CircleOff aria-hidden />Mark all absent</Button>
              </>
            )}
            {submitted && canEdit && !editing && (
              <Button type="button" variant="outline" className="h-10" onClick={() => setEditing(true)}><Pencil aria-hidden />Edit attendance</Button>
            )}
          </div>
          <ul className="divide-y rounded-lg border bg-card">
            {shown.map((r) => {
              const status = marks[r.studentId];
              return (
                <li key={r.studentId} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{r.name}</p>
                    <p className="font-mono text-xs text-muted-foreground">{r.institutionalId ?? "No student ID"}</p>
                  </div>
                  <div role="group" aria-label={`Attendance for ${r.name}`} className="flex items-center gap-2">
                    {status && !["PRESENT", "ABSENT"].includes(status) && <span className="text-xs text-muted-foreground">{STATUS_LABELS[status]}</span>}
                    <button type="button" disabled={locked} aria-pressed={attended(status)} onClick={() => set(r.studentId, "PRESENT")} className={cn("h-11 min-w-24 rounded-md border px-3 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default", attended(status) ? "border-success/40 bg-success/10 font-semibold" : "hover:bg-muted disabled:opacity-60")}>Present</button>
                    <button type="button" disabled={locked} aria-pressed={status === "ABSENT" || status === "EXCUSED"} onClick={() => set(r.studentId, "ABSENT")} className={cn("h-11 min-w-24 rounded-md border px-3 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default", status === "ABSENT" || status === "EXCUSED" ? "border-destructive/40 bg-destructive/10 font-semibold" : "hover:bg-muted disabled:opacity-60")}>Absent</button>
                  </div>
                </li>
              );
            })}
            {shown.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted-foreground">No student matches “{query}”.</li>}
          </ul>
          {error && <Alert variant="destructive"><AlertTitle>Not saved</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
          {editing ? (
            <div className="space-y-3 rounded-lg border bg-card p-4">
              <label htmlFor="edit-reason" className="text-sm font-medium">Reason for the change</label>
              <Input id="edit-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: student arrived late and was marked absent by mistake" maxLength={500} />
              <div className="flex flex-wrap items-center gap-3">
                <Button type="button" size="lg" className="h-11" disabled={busy !== null || changes.length === 0 || reason.trim().length < 5} onClick={saveEdit}>
                  {busy === "submit" && <Loader2 aria-hidden className="animate-spin" />}Save {changes.length || ""} {changes.length === 1 ? "change" : "changes"}
                </Button>
                <Button type="button" variant="ghost" size="lg" className="h-11" onClick={() => { setEditing(false); setMarks(saved); setReason(""); setError(null); }}>Cancel</Button>
                <p className="text-sm text-muted-foreground">The earlier marks stay in the history.</p>
              </div>
            </div>
          ) : (
            !locked && (
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" variant="outline" size="lg" className="h-11" disabled={busy !== null || present + absent === 0} onClick={() => send("draft")}>
                {busy === "draft" ? <Loader2 aria-hidden className="animate-spin" /> : <Save aria-hidden />}Save draft
              </Button>
              {confirming ? (
                <>
                  <Button type="button" size="lg" className="h-11" disabled={busy !== null} onClick={() => send("submit")}>
                    {busy === "submit" && <Loader2 aria-hidden className="animate-spin" />}Yes, submit for {roster.length} students
                  </Button>
                  <Button type="button" variant="ghost" size="lg" className="h-11" onClick={() => setConfirming(false)}>Cancel</Button>
                </>
              ) : (
                <Button type="button" size="lg" className="h-11" disabled={busy !== null || unmarked > 0} onClick={() => setConfirming(true)}>Submit attendance</Button>
              )}
              {unmarked > 0 && <p className="text-sm text-muted-foreground">Mark every student to submit.</p>}
            </div>
            )
          )}
        </>
      )}
    </div>
  );
}
