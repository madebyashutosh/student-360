"use client";

import { Loader2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DocumentList, type ListedDocument } from "@/components/shared/document-list";
import { FileQueue, uploadFiles } from "@/components/shared/file-queue";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api/client";
import { MAX_DOCUMENTS_PER_RECORD, type DocumentView } from "@/modules/recognition/shared";
import { errorMessage } from "./recognition-ui";

/** Certificates and supporting documents, with upload and removal where the server allows it (it re-checks every request). */
export function DocumentManager({ recognitionId, documents, canEdit }: { recognitionId: string; documents: DocumentView[]; canEdit: boolean }) {
  const router = useRouter();
  const [queue, setQueue] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<ListedDocument | null>(null);
  const active = documents.filter((d) => !d.removedAt);
  const retired = documents.filter((d) => d.removedAt);

  async function upload() {
    setBusy(true);
    const failed = await uploadFiles(`/api/v1/recognition/${recognitionId}/documents`, queue);
    setBusy(false);
    if (failed.length) toast.error(failed.join("\n"));
    else toast.success(queue.length === 1 ? "Document uploaded." : "Documents uploaded.");
    setQueue([]);
    router.refresh();
  }

  async function remove() {
    if (!removing) return;
    setBusy(true);
    try {
      await apiRequest(`/api/v1/recognition-documents/${removing.id}`, "DELETE");
      toast.success("Document removed.");
      setRemoving(null);
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err, "The document could not be removed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <DocumentList documents={active} empty="No certificates or supporting documents attached." action={canEdit ? (d) => <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${d.fileName}`} onClick={() => setRemoving(d)}><Trash2 /></Button> : undefined} />
      {retired.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">Earlier documents ({retired.length})</summary>
          <div className="mt-2"><DocumentList documents={retired} /></div>
        </details>
      )}
      {canEdit && (
        <div className="space-y-2">
          <FileQueue files={queue} onChange={setQueue} max={MAX_DOCUMENTS_PER_RECORD} label="Choose certificate or supporting files" />
          {queue.length > 0 && <Button type="button" onClick={upload} disabled={busy}>{busy && <Loader2 className="animate-spin" />} Upload {queue.length} file{queue.length === 1 ? "" : "s"}</Button>}
        </div>
      )}
      <ConfirmDialog open={!!removing} onOpenChange={(v) => !v && setRemoving(null)} title="Remove this document?" description={`${removing?.fileName ?? "The document"} will no longer be listed. The file is kept for the record.`} confirmLabel="Remove" destructive pending={busy} onConfirm={remove} />
    </div>
  );
}
