"use client";

import { Loader2, RotateCcw, Trash2, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/mentoring/form-parts";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api/client";
import { errorMessage } from "./recognition-ui";

/** Withdraws a recognition awarded in error (with a reason) or restores a withdrawn one. Nothing is deleted. */
export function StatusButton({ id, status }: { id: string; status: "ACTIVE" | "WITHDRAWN" }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const withdrawing = status === "ACTIVE";

  async function submit() {
    if (withdrawing && reason.trim().length < 3) return setError("Give the reason for withdrawing this recognition");
    setBusy(true);
    try {
      await apiRequest(`/api/v1/recognition/${id}/status`, "POST", { status: withdrawing ? "WITHDRAWN" : "ACTIVE", reason: reason.trim() || undefined });
      toast.success(withdrawing ? "Recognition withdrawn." : "Recognition restored.");
      setOpen(false);
      setReason("");
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err, "The status could not be changed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>{withdrawing ? <Undo2 /> : <RotateCcw />} {withdrawing ? "Withdraw" : "Restore"}</Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={withdrawing ? "Withdraw this recognition?" : "Restore this recognition?"}
        description={withdrawing ? "The student will no longer see it and it leaves the statistics. The record and its reason are kept." : "The recognition becomes visible to the student again."}
        confirmLabel={withdrawing ? "Withdraw" : "Restore"}
        destructive={withdrawing}
        pending={busy}
        onConfirm={submit}
      >
        {withdrawing && <TextField id="rc-reason" label="Reason" value={reason} onChange={setReason} rows={2} maxLength={1000} error={error} />}
      </ConfirmDialog>
    </>
  );
}

/** Deletes an entry made in error, after confirmation. Use Withdraw for a recognition that was real. */
export function DeleteButton({ id, label, redirectTo }: { id: string; label: string; redirectTo: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function remove() {
    setBusy(true);
    try {
      await apiRequest(`/api/v1/recognition/${id}`, "DELETE");
      toast.success("Recognition deleted.");
      setOpen(false);
      router.push(redirectTo);
    } catch (err) {
      toast.error(errorMessage(err, "The recognition could not be deleted"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>{busy ? <Loader2 className="animate-spin" /> : <Trash2 />} Delete</Button>
      <ConfirmDialog open={open} onOpenChange={setOpen} title="Delete this recognition?" description={`${label} and its documents will be removed permanently. If it was awarded but should no longer count, withdraw it instead.`} confirmLabel="Delete" destructive pending={busy} onConfirm={remove} />
    </>
  );
}
