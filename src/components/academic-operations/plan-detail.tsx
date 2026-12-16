"use client";

import { ArrowDown, ArrowUp, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DeleteImpactDialog } from "@/components/shared/delete-impact-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest } from "@/lib/api/client";
import type { LectureTypeValue } from "@/modules/academic-operations/engine";
import { LECTURE_TYPES, TYPE_LABELS, formatTime, type PlanDetail, type PlanFacultyImpact, type PlannedSessionView, type RoomView } from "@/modules/academic-operations/shared";
import { useEligibleFaculty } from "./use-eligible-faculty";
import { LectureStatusBadge, Section, StatGrid, TypeTag, apiMessage, formatDay, parseSessionLines } from "./ops-ui";

const NONE = "__none__";
const base = "/api/v1/academic-operations/plans";

export function PlanDetailView({ initial, rooms, canManage, structured = false }: { initial: PlanDetail; faculty?: { id: string; name: string }[]; rooms: RoomView[]; canManage: boolean; structured?: boolean }) {
  // Sessions of a teaching-plan snapshot are edited through the section teaching plan, not one by one.
  const flatEditable = canManage && !structured;
  const router = useRouter();
  const [plan, setPlan] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [facultyId, setFacultyId] = useState(initial.facultyId);
  const { faculty } = useEligibleFaculty({ subjectId: initial.subjectId, sectionId: initial.sectionId, academicYear: initial.academicYear });
  const [theoryRoom, setTheoryRoom] = useState(initial.theoryRoomId ?? NONE);
  const [practicalRoom, setPracticalRoom] = useState(initial.practicalRoomId ?? NONE);
  const [adding, setAdding] = useState(false);
  const [addText, setAddText] = useState("");
  const [addType, setAddType] = useState<LectureTypeValue>("THEORY");
  const [addPosition, setAddPosition] = useState("");
  const [editing, setEditing] = useState<PlannedSessionView | null>(null);
  const [editDraft, setEditDraft] = useState<{ type: LectureTypeValue; topic: string; duration: string }>({ type: "THEORY", topic: "", duration: "" });
  const [removing, setRemoving] = useState<PlannedSessionView | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [impact, setImpact] = useState<PlanFacultyImpact | null>(null);

  async function run<T>(action: () => Promise<T>, success: string, failure: string): Promise<T | undefined> {
    setBusy(true);
    try {
      const result = await action();
      toast.success(success);
      return result;
    } catch (err) {
      toast.error(apiMessage(err, failure));
      return undefined;
    } finally {
      setBusy(false);
    }
  }

  const settingsBody = () => ({ facultyId, theoryRoomId: theoryRoom === NONE ? null : theoryRoom, practicalRoomId: practicalRoom === NONE ? null : practicalRoom });

  async function commitSettings(propagate: "NONE" | "FUTURE_UNCHANGED") {
    const next = await run(
      () => apiRequest<PlanDetail>(`${base}/${plan.id}`, "PATCH", { ...settingsBody(), propagate, acknowledgeImpact: propagate === "FUTURE_UNCHANGED" }),
      propagate === "FUTURE_UNCHANGED" ? "Plan and scheduled lectures updated" : "Plan updated",
      "The plan could not be updated",
    );
    if (next) {
      setPlan(next);
      setImpact(null);
      router.refresh();
    }
  }

  // A new faculty member is previewed first: scheduled lectures are only touched after the coordinator has seen which.
  async function saveSettings() {
    if (facultyId === plan.facultyId) return commitSettings("NONE");
    const preview = await run(() => apiRequest<PlanFacultyImpact>(`${base}/${plan.id}/faculty-preview`, "POST", { facultyId }), "Impact calculated", "The impact of the faculty change could not be calculated");
    if (!preview) return;
    if (preview.updatable.length + preview.overridden.length + preview.clashing.length === 0) return commitSettings("NONE");
    setImpact(preview);
  }
  async function addSessions() {
    const sessions = parseSessionLines(addText, addType);
    const position = addPosition ? Number(addPosition) : undefined;
    const next = await run(() => apiRequest<PlanDetail>(`${base}/${plan.id}/sessions`, "POST", { sessions, position }), `${sessions.length} session(s) added`, "The sessions could not be added");
    if (next) {
      setPlan(next);
      setAdding(false);
      setAddText("");
      setAddPosition("");
    }
  }

  async function saveEdit() {
    if (!editing) return;
    const next = await run(
      () => apiRequest<PlanDetail>(`${base}/${plan.id}/sessions/${editing.id}`, "PATCH", { type: editDraft.type, topic: editDraft.topic, durationMinutes: editDraft.duration ? Number(editDraft.duration) : undefined }),
      "Session updated",
      "The session could not be updated",
    );
    if (next) {
      setPlan(next);
      setEditing(null);
    }
  }

  async function move(index: number, delta: -1 | 1) {
    const order = plan.sessions.map((s) => s.id);
    [order[index], order[index + delta]] = [order[index + delta], order[index]];
    const next = await run(() => apiRequest<PlanDetail>(`${base}/${plan.id}/sessions`, "PUT", { order }), "Order updated", "The order could not be changed");
    if (next) setPlan(next);
  }

  const classrooms = rooms.filter((r) => r.isActive && r.kind === "CLASSROOM");
  const labs = rooms.filter((r) => r.isActive && r.kind === "LAB");
  const settingsChanged = facultyId !== plan.facultyId || (theoryRoom === NONE ? null : theoryRoom) !== plan.theoryRoomId || (practicalRoom === NONE ? null : practicalRoom) !== plan.practicalRoomId;

  return (
    <div className="space-y-4">
      <StatGrid
        stats={[
          { label: "Required Theory", value: String(plan.requiredTheory) },
          { label: "Required Practical", value: String(plan.requiredPractical) },
          { label: "Total sessions", value: String(plan.sessions.length) },
          { label: "Unscheduled", value: String(plan.unscheduled), hint: "No live lecture yet" },
          { label: "Faculty", value: plan.facultyName },
          { label: "Section", value: `Section ${plan.sectionName} · ${plan.programLabel}`, hint: `${plan.academicYear} · Semester ${plan.semester}` },
        ]}
      />
      {canManage && (
        <Section title="Faculty and rooms">
          <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="pd-faculty">Faculty</Label>
              <Select value={facultyId} onValueChange={setFacultyId}>
                <SelectTrigger id="pd-faculty" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {!faculty.some((f) => f.id === plan.facultyId) && <SelectItem value={plan.facultyId}>{plan.facultyName}</SelectItem>}
                  {faculty.filter((f) => f.id !== plan.facultyId).map((f) => <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pd-troom">Theory room</Label>
              <Select value={theoryRoom} onValueChange={setTheoryRoom}>
                <SelectTrigger id="pd-troom" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>No fixed room</SelectItem>
                  {classrooms.map((r) => <SelectItem key={r.id} value={r.id}>{r.code} · {r.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pd-proom">Practical lab</Label>
              <Select value={practicalRoom} onValueChange={setPracticalRoom}>
                <SelectTrigger id="pd-proom" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>No fixed lab</SelectItem>
                  {labs.map((r) => <SelectItem key={r.id} value={r.id}>{r.code} · {r.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-end">
              <Button onClick={saveSettings} disabled={busy || !settingsChanged}>{busy && <Loader2 className="animate-spin" />} Save changes</Button>
            </div>
          </div>
        </Section>
      )}
      <Dialog open={!!impact} onOpenChange={(v) => !v && !busy && setImpact(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Change the plan faculty</DialogTitle>
            <DialogDescription>
              {plan.facultyName} → {impact?.toFacultyName}. Completed lectures are never changed, and lectures that were reassigned one by one keep their faculty.
            </DialogDescription>
          </DialogHeader>
          {impact && (
            <ul className="space-y-1 text-sm">
              <li><span className="font-medium tabular-nums">{impact.updatable.length}</span> future scheduled lecture(s) can move to {impact.toFacultyName}.</li>
              <li><span className="font-medium tabular-nums">{impact.overridden.length}</span> were reassigned individually and stay as they are.</li>
              <li><span className="font-medium tabular-nums">{impact.clashing.length}</span> clash with {impact.toFacultyName}’s other lectures and stay as they are.</li>
              <li className="text-muted-foreground">{impact.completedUntouched} completed lecture(s) are not affected.</li>
            </ul>
          )}
          {impact && impact.clashing.length > 0 && (
            <ul className="max-h-32 overflow-y-auto rounded-md border p-2 text-xs text-muted-foreground">
              {impact.clashing.map((i) => <li key={i.lectureId}>{formatDay(i.date)} · {formatTime(i.startMinutes)}{i.sequence ? ` · session ${i.sequence}` : ""}</li>)}
            </ul>
          )}
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setImpact(null)}>Cancel</Button>
            <Button variant="outline" disabled={busy} onClick={() => commitSettings("NONE")}>Change plan only</Button>
            {impact && impact.updatable.length > 0 && (
              <Button disabled={busy} onClick={() => commitSettings("FUTURE_UNCHANGED")}>{busy && <Loader2 className="animate-spin" />} Change plan and {impact.updatable.length} lecture(s)</Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Section
        title="Planned sessions"
        actions={
          canManage && (
            <div className="flex gap-2">
              {flatEditable && <Button size="sm" onClick={() => setAdding(true)}><Plus /> Add sessions</Button>}
              <Button size="sm" variant="outline" onClick={() => setDeleting(true)}><Trash2 /> Delete plan</Button>
            </div>
          )
        }
      >
        {plan.sessions.length === 0 ? (
          <div className="p-4">
            <EmptyState icon={Plus} title="No sessions planned" description="Add the Theory and Practical sessions this subject needs. Their order is the order they are taught." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12 text-right">#</TableHead>
                  <TableHead className="w-14">Type</TableHead>
                  <TableHead>Topic</TableHead>
                  <TableHead className="w-24 text-right">Minutes</TableHead>
                  <TableHead>Scheduled</TableHead>
                  {flatEditable && <TableHead className="w-36 text-right">Actions</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {plan.sessions.map((s, i) => (
                  <TableRow key={s.id}>
                    <TableCell className="text-right tabular-nums">{s.sequence}</TableCell>
                    <TableCell><TypeTag type={s.type} /></TableCell>
                    <TableCell className="max-w-96 truncate" title={s.topic}>{s.topic}</TableCell>
                    <TableCell className="text-right tabular-nums">{s.durationMinutes ?? "—"}</TableCell>
                    <TableCell>
                      {s.lecture ? (
                        <span className="flex flex-wrap items-center gap-2 text-xs">
                          {formatDay(s.lecture.date)} {formatTime(s.lecture.startMinutes)}
                          <LectureStatusBadge status={s.lecture.status} />
                        </span>
                      ) : (
                        <StatusBadge status="pending">Not scheduled</StatusBadge>
                      )}
                    </TableCell>
                    {flatEditable && (
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="icon-xs" aria-label={`Move session ${s.sequence} up`} disabled={busy || i === 0} onClick={() => move(i, -1)}><ArrowUp /></Button>
                          <Button variant="ghost" size="icon-xs" aria-label={`Move session ${s.sequence} down`} disabled={busy || i === plan.sessions.length - 1} onClick={() => move(i, 1)}><ArrowDown /></Button>
                          <Button variant="ghost" size="icon-xs" aria-label={`Edit session ${s.sequence}`} onClick={() => { setEditing(s); setEditDraft({ type: s.type, topic: s.topic, duration: s.durationMinutes ? String(s.durationMinutes) : "" }); }}><Pencil /></Button>
                          <Button variant="ghost" size="icon-xs" aria-label={`Remove session ${s.sequence}`} onClick={() => setRemoving(s)}><Trash2 /></Button>
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Section>

      <Dialog open={adding} onOpenChange={(v) => !busy && setAdding(v)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Add sessions</DialogTitle>
            <DialogDescription>One session per line. Start a line with “T:” for Theory or “P:” for Practical; other lines use the default type.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Textarea rows={8} value={addText} onChange={(e) => setAddText(e.target.value)} aria-label="Sessions" placeholder={"T: Introduction to the subject\nP: Lab 1 – Environment setup"} />
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="as-type">Default type</Label>
                <Select value={addType} onValueChange={(v) => setAddType(v === "PRACTICAL" ? "PRACTICAL" : "THEORY")}>
                  <SelectTrigger id="as-type" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>{LECTURE_TYPES.map((t) => <SelectItem key={t} value={t}>{TYPE_LABELS[t]}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="as-pos">Insert at position (optional)</Label>
                <Input id="as-pos" type="number" min={1} value={addPosition} onChange={(e) => setAddPosition(e.target.value)} placeholder="End of plan" />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAdding(false)} disabled={busy}>Cancel</Button>
            <Button onClick={addSessions} disabled={busy || parseSessionLines(addText, addType).length === 0}>{busy && <Loader2 className="animate-spin" />} Add {parseSessionLines(addText, addType).length || ""} session(s)</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editing} onOpenChange={(v) => !busy && !v && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit session {editing?.sequence}</DialogTitle>
            <DialogDescription>Changes apply to the planned session and its scheduled lecture.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="es-type">Type</Label>
              <Select value={editDraft.type} onValueChange={(v) => setEditDraft((d) => ({ ...d, type: v === "PRACTICAL" ? "PRACTICAL" : "THEORY" }))}>
                <SelectTrigger id="es-type" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{LECTURE_TYPES.map((t) => <SelectItem key={t} value={t}>{TYPE_LABELS[t]}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="es-topic">Topic</Label>
              <Input id="es-topic" value={editDraft.topic} onChange={(e) => setEditDraft((d) => ({ ...d, topic: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="es-dur">Duration in minutes (optional)</Label>
              <Input id="es-dur" type="number" min={15} max={240} value={editDraft.duration} onChange={(e) => setEditDraft((d) => ({ ...d, duration: e.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)} disabled={busy}>Cancel</Button>
            <Button onClick={saveEdit} disabled={busy || editDraft.topic.trim().length < 2}>{busy && <Loader2 className="animate-spin" />} Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {removing && (
        <DeleteImpactDialog<PlanDetail>
          open
          onOpenChange={(v) => !v && setRemoving(null)}
          target={{ type: "planned_session", id: removing.id, parentId: plan.id, kindLabel: "Session", name: `session ${removing.sequence} (“${removing.topic}”)` }}
          deleteUrl={`${base}/${plan.id}/sessions/${removing.id}`}
          successMessage="Session removed"
          simpleDescription={`Session ${removing.sequence} (“${removing.topic}”) leaves the plan. Sessions that were already taught cannot be removed.`}
          onDeleted={(next) => setPlan(next)}
        />
      )}
      {deleting && (
        <DeleteImpactDialog
          open
          onOpenChange={(v) => !v && setDeleting(false)}
          target={{ type: "lecture_plan", id: plan.id, kindLabel: "Plan", name: `${plan.subjectCode} · ${plan.sectionName}` }}
          deleteUrl={`${base}/${plan.id}`}
          successMessage="Plan deleted"
          simpleDescription="The plan is deleted. Plans with scheduled or completed lectures cannot be deleted."
          onDeleted={() => router.push("/academic-operations/plans")}
        />
      )}
    </div>
  );
}
