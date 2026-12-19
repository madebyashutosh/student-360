"use client";

import { Check, CornerUpLeft, Loader2, Play, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/mentoring/form-parts";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api/client";
import { errorMessage } from "./events-ui";

type Decision = "START_REVIEW" | "APPROVE" | "REQUEST_CORRECTION" | "REJECT";

const DONE: Record<Decision, string> = {
  START_REVIEW: "Review started.",
  APPROVE: "Achievement approved.",
  REQUEST_CORRECTION: "Correction requested. The student can now update and resubmit.",
  REJECT: "Achievement rejected.",
};

/** Reviewer actions. Rejecting and requesting corrections need a reason; the server enforces every rule again. */
export function ReviewPanel({ id, status }: { id: string; status: "PENDING_VERIFICATION" | "UNDER_REVIEW" }) {
  const router = useRouter();
  const [remarks, setRemarks] = useState("");
  const [busy, setBusy] = useState<Decision | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function decide(decision: Decision) {
    if ((decision === "REJECT" || decision === "REQUEST_CORRECTION") && remarks.trim().length < 3) {
      setError("Give a reason or specific feedback first.");
      return;
    }
    setError(null);
    setBusy(decision);
    try {
      await apiRequest(`/api/v1/achievements/${id}/review`, "POST", { decision, remarks: remarks.trim() || undefined });
      toast.success(DONE[decision]);
      setRemarks("");
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err, "The decision could not be saved"));
    } finally {
      setBusy(null);
    }
  }

  const icon = (d: Decision, node: React.ReactNode) => (busy === d ? <Loader2 className="animate-spin" /> : node);
  return (
    <div className="space-y-3 p-4">
      <TextField id="rv-remarks" label="Remarks" value={remarks} onChange={setRemarks} rows={3} maxLength={1000} hint="Required when rejecting or requesting a correction. Students see this feedback." error={error ?? undefined} />
      <div className="flex flex-wrap gap-2">
        {status === "PENDING_VERIFICATION" && <Button variant="outline" onClick={() => decide("START_REVIEW")} disabled={!!busy}>{icon("START_REVIEW", <Play />)} Start review</Button>}
        <Button onClick={() => decide("APPROVE")} disabled={!!busy}>{icon("APPROVE", <Check />)} Approve</Button>
        <Button variant="outline" onClick={() => decide("REQUEST_CORRECTION")} disabled={!!busy}>{icon("REQUEST_CORRECTION", <CornerUpLeft />)} Request correction</Button>
        <Button variant="destructive" onClick={() => decide("REJECT")} disabled={!!busy}>{icon("REJECT", <X />)} Reject</Button>
      </div>
    </div>
  );
}

export function ResubmitButton({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function resubmit() {
    setBusy(true);
    try {
      await apiRequest(`/api/v1/achievements/${id}/resubmit`, "POST");
      toast.success("Resubmitted for verification.");
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err, "The record could not be resubmitted"));
    } finally {
      setBusy(false);
    }
  }
  return <Button onClick={resubmit} disabled={busy}>{busy && <Loader2 className="animate-spin" />} Resubmit for review</Button>;
}
