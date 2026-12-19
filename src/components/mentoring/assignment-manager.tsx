"use client";

import { Loader2, UserCheck, UserMinus, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiRequest } from "@/lib/api/client";
import { formatDate } from "@/lib/utils";
import { errorMessage } from "./mentoring-ui";

export interface AssignmentRow {
  studentId: string;
  name: string;
  institutionalId: string | null;
  context: string;
  mentorId: string | null;
  mentorName: string | null;
  since: string | null;
}

interface Props {
  rows: AssignmentRow[];
  mentors: { id: string; name: string; activeStudents: number }[];
  canManage: boolean;
}

/** Bulk mentor assignment. Moving a student who already has a different mentor always goes through a confirmation with a required reason. */
export function AssignmentManager({ rows, mentors, canManage }: Props) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [mentorId, setMentorId] = useState("");
  const [reason, setReason] = useState("");
  const [confirm, setConfirm] = useState<"reassign" | "end" | null>(null);
  const [busy, setBusy] = useState(false);

  const mentor = mentors.find((m) => m.id === mentorId);
  const chosen = rows.filter((r) => selected.has(r.studentId));
  const moving = chosen.filter((r) => r.mentorId && r.mentorId !== mentorId);
  const allSelected = rows.length > 0 && selected.size === rows.length;
  const toggle = (id: string, on: boolean) => setSelected((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });

  async function submit(kind: "assign" | "end") {
    setBusy(true);
    try {
      const ids = chosen.map((r) => r.studentId);
      if (kind === "end") {
        const res = await apiRequest<{ ended: number }>("/api/v1/mentoring/assignments/end", "POST", { studentIds: ids, reason });
        toast.success(`${res.ended} assignment(s) ended. They stay in the history.`);
      } else {
        const res = await apiRequest<{ assigned: number; reassigned: number; unchanged: number }>("/api/v1/mentoring/assignments", "POST", { studentIds: ids, mentorId, reason: reason.trim() || undefined, reassign: moving.length > 0 });
        toast.success(`${res.assigned} assigned, ${res.reassigned} reassigned${res.unchanged ? `, ${res.unchanged} already had this mentor` : ""}.`);
      }
      setSelected(new Set());
      setReason("");
      setConfirm(null);
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err, "The assignment could not be saved"));
    } finally {
      setBusy(false);
    }
  }

  const needsReason = confirm === "end" || moving.length > 0;

  return (
    <div>
      {canManage && (
        <div className="flex flex-wrap items-center gap-2 border-b p-3">
          <span className="text-sm text-muted-foreground" aria-live="polite">{selected.size} selected</span>
          <Select value={mentorId} onValueChange={setMentorId}>
            <SelectTrigger className="w-60" aria-label="Mentor"><SelectValue placeholder="Choose a mentor" /></SelectTrigger>
            <SelectContent>{mentors.map((m) => <SelectItem key={m.id} value={m.id}>{m.name} · {m.activeStudents} student{m.activeStudents === 1 ? "" : "s"}</SelectItem>)}</SelectContent>
          </Select>
          <Button disabled={!selected.size || !mentorId || busy} onClick={() => (moving.length ? setConfirm("reassign") : submit("assign"))}>
            {busy && !confirm ? <Loader2 className="animate-spin" /> : <UserCheck />} Assign mentor
          </Button>
          {chosen.some((r) => r.mentorId) && (
            <Button variant="outline" disabled={busy} onClick={() => setConfirm("end")}><UserMinus /> End assignment</Button>
          )}
        </div>
      )}
      {rows.length === 0 ? (
        <div className="p-4"><EmptyState icon={Users} title="No students to show" description="Adjust the filters, or choose another view." /></div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              {canManage && <TableHead className="w-10"><Checkbox aria-label="Select all" checked={allSelected} onCheckedChange={(v) => setSelected(v === true ? new Set(rows.map((r) => r.studentId)) : new Set())} /></TableHead>}
              <TableHead>Student</TableHead>
              <TableHead className="hidden md:table-cell">Department · batch · semester</TableHead>
              <TableHead>Mentor</TableHead>
              <TableHead className="hidden sm:table-cell">Since</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.studentId} data-state={selected.has(r.studentId) ? "selected" : undefined}>
                {canManage && <TableCell><Checkbox aria-label={`Select ${r.name}`} checked={selected.has(r.studentId)} onCheckedChange={(v) => toggle(r.studentId, v === true)} /></TableCell>}
                <TableCell className="max-w-56">
                  <Link href={`/students/${r.studentId}?tab=mentoring`} className="block truncate font-medium hover:underline">{r.name}</Link>
                  <span className="block truncate font-mono text-xs text-muted-foreground">{r.institutionalId ?? "—"}</span>
                </TableCell>
                <TableCell className="hidden max-w-64 truncate text-muted-foreground md:table-cell">{r.context}</TableCell>
                <TableCell>{r.mentorName ?? <span className="text-muted-foreground">Not assigned</span>}</TableCell>
                <TableCell className="hidden text-muted-foreground sm:table-cell">{r.since ? formatDate(r.since) : "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(v) => !v && setConfirm(null)}
        title={confirm === "end" ? "End mentor assignments?" : "Reassign mentor?"}
        description={confirm === "end"
          ? `${chosen.filter((r) => r.mentorId).length} student(s) will have no mentor. The mentor loses access to them, and the assignment stays in the history.`
          : `${moving.length} student(s) currently have a different mentor. They move to ${mentor?.name ?? "the new mentor"}; the previous mentor loses access and the change stays in the history.`}
        confirmLabel={confirm === "end" ? "End assignments" : "Reassign"}
        destructive={confirm === "end"}
        pending={busy}
        onConfirm={() => reason.trim() && submit(confirm === "end" ? "end" : "assign")}
      >
        {needsReason && <Input aria-label="Reason" placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />}
      </ConfirmDialog>
    </div>
  );
}
