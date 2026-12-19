"use client";

import { Loader2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api/client";
import { errorMessage } from "./placements-ui";

/** Deletes a record entered in error, after confirmation. Use the Withdrawn status for an offer that was real. */
export function DeletePlacementButton({ id, label, redirectTo }: { id: string; label: string; redirectTo?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function remove() {
    setBusy(true);
    try {
      await apiRequest(`/api/v1/placements/${id}`, "DELETE");
      toast.success("Placement record deleted.");
      setOpen(false);
      if (redirectTo) router.push(redirectTo);
      else router.refresh();
    } catch (err) {
      toast.error(errorMessage(err, "The record could not be deleted"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>{busy ? <Loader2 className="animate-spin" /> : <Trash2 />} Delete</Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Delete this placement record?"
        description={`${label} and its documents and history will be removed permanently. If the offer was real but did not proceed, set its status to Withdrawn or Declined instead.`}
        confirmLabel="Delete record"
        destructive
        pending={busy}
        onConfirm={remove}
      />
    </>
  );
}
