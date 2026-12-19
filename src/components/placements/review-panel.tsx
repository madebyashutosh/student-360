"use client";

import { Check, CornerUpLeft, Loader2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/mentoring/form-parts";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api/client";
import type { PlacementVerificationStatus } from "@/modules/placements/shared";
import { errorMessage } from "./placements-ui";

type Decision = "VERIFY" | "REJECT" | "REQUEST_CORRECTION";

const DONE: Record<Decision, string> = {
  VERIFY: "Placement record verified.",
  REQUEST_CORRECTION: "Correction requested.",
  REJECT: "Placement record rejected.",
};

/** Reviewer actions. Rejecting and requesting corrections need a reason; the server enforces every rule again. */
export function ReviewPanel({ id, status }: { id: string; status: PlacementVerificationStatus }) {
  const router = useRouter();
  const [remarks, setRemarks] = useState("");
  const [busy, setBusy] = useState<Decision | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function decide(decision: Decision) {
    if (decision !== "VERIFY" && remarks.trim().length < 3) {
      setError("Give a reason or specific feedback first.");
      return;
    }
    setError(null);
    setBusy(decision);
    try {
      await apiRequest(`/api/v1/placements/${id}/review`, "POST", { decision, remarks: remarks.trim() || undefined });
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
      <TextField id="pl-remarks" label="Remarks" value={remarks} onChange={setRemarks} rows={3} maxLength={1000} hint="Required when rejecting or requesting a correction. Students see this feedback." error={error ?? undefined} />
      <div className="flex flex-wrap gap-2">
        {status === "PENDING" && <Button onClick={() => decide("VERIFY")} disabled={!!busy}>{icon("VERIFY", <Check />)} Verify</Button>}
        <Button variant="outline" onClick={() => decide("REQUEST_CORRECTION")} disabled={!!busy}>{icon("REQUEST_CORRECTION", <CornerUpLeft />)} Request correction</Button>
        <Button variant="destructive" onClick={() => decide("REJECT")} disabled={!!busy}>{icon("REJECT", <X />)} Reject</Button>
      </div>
    </div>
  );
}
