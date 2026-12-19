"use client";

import { Loader2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DocumentList, type ListedDocument } from "@/components/shared/document-list";
import { FileQueue, uploadFiles } from "@/components/shared/file-queue";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api/client";
import { MAX_EVIDENCE_PER_CASE, type DocumentView } from "@/modules/conduct/shared";
import { errorMessage } from "./conduct-ui";

/**
 * Case documents. Staff evidence is private unless it was explicitly shared with the student; response attachments belong
 * to the student's response and cannot be removed. Every open is audited by the server.
 */
export function EvidenceManager({ caseId, documents, canUpload, canRemove, kind = "EVIDENCE" }: { caseId: string; documents: DocumentView[]; canUpload: boolean; canRemove: boolean; kind?: "EVIDENCE" | "DECISION_DOCUMENT" }) {
  const router = useRouter();
  const [queue, setQueue] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<ListedDocument | null>(null);
  const mine = documents.filter((d) => d.kind === kind);
  const active = mine.filter((d) => !d.removedAt);
  const retired = mine.filter((d) => d.removedAt);
  const byId = new Map(documents.map((d) => [d.id, d]));

  async function upload() {
    setBusy(true);
    const failed = await uploadFiles(`/api/v1/conduct/cases/${caseId}/documents`, queue, { kind });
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
      await apiRequest(`/api/v1/conduct-documents/${removing.id}`, "DELETE");
      toast.success("Document removed. It stays in the case history.");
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
      <DocumentList
        documents={active}
        empty={kind === "EVIDENCE" ? "No evidence attached." : "No decision documents attached."}
        note={(d) => (byId.get(d.id)?.sharedWithStudent ? <StatusBadge status="info">Shared with student</StatusBadge> : <span className="text-xs text-muted-foreground">Private</span>)}
        action={canRemove ? (d) => <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${d.fileName}`} onClick={() => setRemoving(d)}><Trash2 /></Button> : undefined}
      />
      {retired.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">Removed documents ({retired.length})</summary>
          <div className="mt-2"><DocumentList documents={retired} /></div>
        </details>
      )}
      {canUpload && (
        <div className="space-y-2">
          <FileQueue files={queue} onChange={setQueue} max={MAX_EVIDENCE_PER_CASE} label="Choose files" />
          {queue.length > 0 && <Button type="button" onClick={upload} disabled={busy}>{busy && <Loader2 className="animate-spin" />} Upload {queue.length} file{queue.length === 1 ? "" : "s"}</Button>}
          <p className="text-xs text-muted-foreground">{kind === "EVIDENCE" ? "Evidence is private. Choose what to share when you request the student's response." : "Decision documents are shared with the student when you communicate the outcome."}</p>
        </div>
      )}
      <ConfirmDialog open={!!removing} onOpenChange={(v) => !v && setRemoving(null)} title="Remove this document?" description={`${removing?.fileName ?? "The document"} will no longer be listed as current. The file is kept in the case history.`} confirmLabel="Remove" destructive pending={busy} onConfirm={remove} />
    </div>
  );
}
