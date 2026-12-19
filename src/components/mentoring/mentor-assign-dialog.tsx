"use client";

import { Loader2, UserCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiRequest } from "@/lib/api/client";
import type { MentoringOptions } from "@/modules/mentoring/shared";
import { errorMessage } from "./mentoring-ui";

/** Assign or change one student's mentor from the profile. Changing always asks for confirmation and a reason. */
export function MentorAssignDialog({ studentId, studentName, currentMentor }: { studentId: string; studentName: string; currentMentor: { id: string; name: string } | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [mentors, setMentors] = useState<MentoringOptions["mentors"] | null>(null);
  const [mentorId, setMentorId] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  async function begin() {
    setOpen(true);
    if (mentors) return;
    try {
      setMentors((await apiRequest<MentoringOptions>("/api/v1/mentoring/options", "GET")).mentors);
    } catch (err) {
      toast.error(errorMessage(err, "Mentors could not be loaded"));
      setOpen(false);
    }
  }

  async function submit() {
    setBusy(true);
    try {
      await apiRequest("/api/v1/mentoring/assignments", "POST", { studentIds: [studentId], mentorId, reason: reason.trim() || undefined, reassign: !!currentMentor });
      toast.success(currentMentor ? "Mentor reassigned. The previous assignment is kept in the history." : "Mentor assigned.");
      setOpen(false);
      setReason("");
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err, "The mentor could not be assigned"));
    } finally {
      setBusy(false);
    }
  }

  const options = (mentors ?? []).filter((m) => m.id !== currentMentor?.id);
  return (
    <>
      <Button variant="outline" size="sm" onClick={begin}><UserCheck /> {currentMentor ? "Change mentor" : "Assign mentor"}</Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={currentMentor ? "Change mentor?" : "Assign mentor"}
        description={currentMentor ? `${studentName} is currently mentored by ${currentMentor.name}. Changing the mentor removes that mentor's access to this student; the assignment stays in the history.` : `Choose the mentor for ${studentName}.`}
        confirmLabel={currentMentor ? "Change mentor" : "Assign mentor"}
        pending={busy}
        onConfirm={() => mentorId && (!currentMentor || reason.trim()) && submit()}
      >
        <div className="space-y-2">
          {mentors === null ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading mentors…</p> : (
            <Select value={mentorId} onValueChange={setMentorId}>
              <SelectTrigger aria-label="Mentor" className="w-full"><SelectValue placeholder="Choose a mentor" /></SelectTrigger>
              <SelectContent>{options.map((m) => <SelectItem key={m.id} value={m.id}>{m.name} · {m.activeStudents} student{m.activeStudents === 1 ? "" : "s"}</SelectItem>)}</SelectContent>
            </Select>
          )}
          <Input aria-label="Reason" placeholder={currentMentor ? "Reason (required)" : "Reason (optional)"} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
        </div>
      </ConfirmDialog>
    </>
  );
}
