"use client";

import { Loader2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { apiRequest } from "@/lib/api/client";
import { formatDateTime } from "@/lib/utils";
import type { LectureDetail } from "@/modules/academic-operations/lecture-detail";
import { CHANGE_ACTION_LABELS, TYPE_LABELS, timeRange, type RoomView, type SlotView } from "@/modules/academic-operations/shared";
import { ClassActionDialog, actionTitle, type ClassActionKind } from "./class-actions";
import { ChangeActionBadge, ExtraTag, LectureStatusBadge, TypeTag, apiMessage, formatDay } from "./ops-ui";

const base = "/api/v1/academic-operations";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

const roomName = (rooms: RoomView[], id: string | null) => (id ? (rooms.find((r) => r.id === id)?.code ?? "Another room") : "No room");

/**
 * The single class detail for every timetable view: facts, linked lecture plan, history and the actions the server says the
 * viewer may take. Actions never run here; each opens a dialog that calls the validating endpoint, then the drawer reloads.
 */
export function ClassDrawer({ lectureId, slots, rooms, onClose, onChanged }: { lectureId: string | null; slots: SlotView[]; rooms: RoomView[]; onClose: () => void; onChanged: () => void }) {
  const [state, setState] = useState<{ id: string; detail: LectureDetail } | null>(null);
  const [error, setError] = useState<{ id: string; message: string } | null>(null);
  const [action, setAction] = useState<ClassActionKind | null>(null);

  const load = useCallback(async (id: string) => {
    try {
      const detail = await apiRequest<LectureDetail>(`${base}/lectures/${id}`, "GET");
      setState({ id, detail });
      setError(null);
    } catch (err) {
      setError({ id, message: apiMessage(err, "The class could not be loaded") });
    }
  }, []);

  useEffect(() => {
    if (!lectureId) return;
    let live = true;
    apiRequest<LectureDetail>(`${base}/lectures/${lectureId}`, "GET")
      .then((detail) => {
        if (!live) return;
        setState({ id: lectureId, detail });
        setError(null);
      })
      .catch((err) => live && setError({ id: lectureId, message: apiMessage(err, "The class could not be loaded") }));
    return () => { live = false; };
  }, [lectureId]);

  const detail = state && state.id === lectureId ? state.detail : null;
  const failed = error && error.id === lectureId ? error.message : null;
  const l = detail?.lecture;
  const a = detail?.actions;

  async function done() {
    setAction(null);
    if (lectureId) await load(lectureId);
    onChanged();
  }

  const buttons: { kind: ClassActionKind; show: boolean; primary?: boolean; destructive?: boolean }[] = a
    ? [
        { kind: "complete", show: a.complete, primary: true },
        { kind: "reschedule", show: a.reschedule },
        { kind: "faculty", show: a.changeFaculty },
        { kind: "room", show: a.changeRoom },
        { kind: "restore", show: a.restore, primary: true },
        { kind: "convert", show: a.convertToRequired },
        { kind: "not-conducted", show: a.markNotConducted },
        { kind: "issue", show: a.reportIssue },
        { kind: "cancel", show: a.cancel, destructive: true },
      ]
    : [];
  const visible = buttons.filter((b) => b.show);

  return (
    <Sheet open={!!lectureId} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-lg" aria-describedby={undefined}>
        <SheetHeader className="border-b">
          <SheetTitle className="flex flex-wrap items-center gap-2 pr-8">
            {l ? (
              <>
                <span className="font-mono text-sm">{l.subjectCode}</span>
                <span className="truncate">{l.subjectName}</span>
              </>
            ) : (
              "Class details"
            )}
          </SheetTitle>
          {l && (
            <SheetDescription asChild>
              <div className="flex flex-wrap items-center gap-1.5">
                <TypeTag type={l.type} long />
                {l.kind === "EXTRA" ? <ExtraTag /> : <span className="inline-flex h-5 items-center rounded-md border px-1.5 text-xs font-medium">Required</span>}
                <LectureStatusBadge status={l.status} />
              </div>
            </SheetDescription>
          )}
        </SheetHeader>

        {!detail || !l || !a ? (
          <div className="p-4 text-sm text-muted-foreground">{failed ?? <span className="flex items-center gap-2"><Loader2 className="size-4 animate-spin" /> Loading…</span>}</div>
        ) : (
          <div className="space-y-5 p-4">
            {visible.length > 0 && (
              <div className="flex flex-wrap gap-2" role="group" aria-label="Class actions">
                {visible.map((b) => (
                  <Button key={b.kind} size="sm" variant={b.destructive ? "destructive" : b.primary ? "default" : "outline"} onClick={() => setAction(b.kind)}>
                    {actionTitle(b.kind)}
                  </Button>
                ))}
              </div>
            )}

            <section aria-label="Class information">
              <h3 className="mb-2 text-sm font-semibold">Class information</h3>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                <Field label="Section">Section {l.sectionName} · {l.programLabel}</Field>
                <Field label="Faculty">
                  {l.facultyName}
                  {detail.plan?.facultyOverridden && <span className="block text-xs text-muted-foreground">Reassigned from the plan faculty ({detail.plan.facultyName})</span>}
                </Field>
                <Field label="Date">{formatDay(l.date)}</Field>
                <Field label="Time"><span className="font-mono text-xs">{timeRange(l.startMinutes, l.endMinutes)}</span></Field>
                <Field label="Room">{l.roomLabel ?? "No room"}</Field>
                <Field label="Class type">{l.kind === "EXTRA" ? "Extra (not counted as required)" : `Required${l.sequence ? ` · lecture ${l.sequence}` : ""} · ${TYPE_LABELS[l.type]}`}</Field>
              </dl>
            </section>

            <section aria-label="Lecture plan">
              <h3 className="mb-2 text-sm font-semibold">Lecture plan</h3>
              <dl className="space-y-3">
                <Field label={l.kind === "EXTRA" ? "Purpose" : "Planned topic"}>{l.topic ?? "—"}</Field>
                {l.extraReason && <Field label="Reason for the extra class">{l.extraReason}</Field>}
                {detail.syllabus && detail.syllabus.planned.length > 0 && (
                  <Field label="Planned subtopics">
                    <ul className="space-y-0.5">
                      {detail.syllabus.planned.map((s) => (
                        <li key={s.id} className={s.done ? "text-muted-foreground" : undefined}>
                          {s.done ? "✓ " : "• "}{s.name} <span className="text-xs text-muted-foreground">{s.topic}</span>
                        </li>
                      ))}
                    </ul>
                  </Field>
                )}
              </dl>
            </section>

            {(detail.completion || (detail.syllabus && detail.syllabus.taught.length > 0)) && (
              <section aria-label="Completion">
                <h3 className="mb-2 text-sm font-semibold">Completion</h3>
                <dl className="space-y-3">
                  {detail.completion && (
                    <>
                      <Field label="Completed">{formatDateTime(detail.completion.completedAt)}{detail.completion.completedBy ? ` by ${detail.completion.completedBy}` : ""}</Field>
                      {detail.completion.actualDate && detail.completion.actualDate !== l.date && <Field label="Conducted on">{formatDay(detail.completion.actualDate)}</Field>}
                      {detail.completion.actualTopic && <Field label="Topic covered">{detail.completion.actualTopic}</Field>}
                      {detail.completion.remarks && <Field label="Remarks">{detail.completion.remarks}</Field>}
                    </>
                  )}
                  {detail.syllabus && detail.syllabus.taught.length > 0 && (
                    <Field label="Subtopics recorded">
                      <ul className="space-y-0.5">{detail.syllabus.taught.map((t) => <li key={t.id}>{t.name} <span className="text-xs text-muted-foreground">{t.topic}{t.complete ? "" : " · part of it"}</span></li>)}</ul>
                    </Field>
                  )}
                </dl>
              </section>
            )}

            {l.issueReport && (
              <section aria-label="Reported issue">
                <h3 className="mb-2 text-sm font-semibold">Reported issue</h3>
                <p className="text-sm">{l.issueReport}</p>
              </section>
            )}

            <section aria-label="History">
              <h3 className="mb-2 text-sm font-semibold">History</h3>
              <p className="mb-2 text-xs text-muted-foreground">
                Originally {formatDay(detail.original.date)}
                {detail.original.startMinutes !== null && detail.original.endMinutes !== null ? ` ${timeRange(detail.original.startMinutes, detail.original.endMinutes)}` : ""}
                {l.rescheduleCount > 0 ? ` · rescheduled ${l.rescheduleCount} time${l.rescheduleCount === 1 ? "" : "s"}` : ""}
              </p>
              {detail.history.length === 0 ? (
                <p className="text-sm text-muted-foreground">{a.manage || a.reportIssue ? "No history recorded." : "History is visible to staff."}</p>
              ) : (
                <ol className="space-y-3 border-l pl-3">
                  {detail.history.map((c) => (
                    <li key={c.id} className="space-y-0.5 text-sm">
                      <div className="flex flex-wrap items-center gap-2"><ChangeActionBadge action={c.action} /><span className="text-xs text-muted-foreground">{formatDateTime(c.createdAt)} · {c.actorLabel}</span></div>
                      <p className="text-xs">
                        {c.fromDate && c.toDate && (c.fromDate !== c.toDate || c.fromStart !== c.toStart) && <>From {formatDay(c.fromDate)}{c.fromStart !== null && c.fromEnd !== null ? ` ${timeRange(c.fromStart, c.fromEnd)}` : ""} to {formatDay(c.toDate)}{c.toStart !== null && c.toEnd !== null ? ` ${timeRange(c.toStart, c.toEnd)}` : ""}. </>}
                        {c.fromFacultyName && c.toFacultyName && <>Faculty {c.fromFacultyName} → {c.toFacultyName}. </>}
                        {c.action === "ROOM_CHANGED" && <>Room {roomName(rooms, c.fromRoom)} → {roomName(rooms, c.toRoom)}. </>}
                        {c.fromStatus && c.toStatus && c.fromStatus !== c.toStatus && <>{c.fromStatus.toLowerCase().replace("_", " ")} → {c.toStatus.toLowerCase().replace("_", " ")}. </>}
                      </p>
                      {c.reason && <p className="text-xs text-muted-foreground">“{c.reason}”</p>}
                      <span className="sr-only">{CHANGE_ACTION_LABELS[c.action]}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>
        )}

        {detail && <ClassActionDialog kind={action} detail={detail} slots={slots} rooms={rooms} onClose={() => setAction(null)} onDone={done} />}
      </SheetContent>
    </Sheet>
  );
}
