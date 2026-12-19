"use client";

import { FileText, Loader2, Trash2, Upload, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { checkFile } from "@/components/events/document-manager";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { apiRequest, apiUpload } from "@/lib/api/client";
import { MAX_DOCUMENTS_PER_RECORD, type DocumentView } from "@/modules/placements/shared";
import { DocumentList, errorMessage, formatBytes } from "./placements-ui";

/** Uploads one file at a time; returns messages for the files that failed. */
export async function uploadFiles(url: string, files: File[]): Promise<string[]> {
  const failed: string[] = [];
  for (const file of files) {
    const form = new FormData();
    form.set("file", file);
    try {
      await apiUpload(url, form);
    } catch (err) {
      failed.push(`${file.name}: ${errorMessage(err, "upload failed")}`);
    }
  }
  return failed;
}

/** Files chosen in a form, uploaded after the record is saved. The server re-validates type, size and content. */
export function FileQueue({ files, onChange }: { files: File[]; onChange: (f: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  function add(list: FileList | null) {
    if (!list) return;
    const next = [...files];
    for (const file of Array.from(list)) {
      const problem = checkFile(file);
      if (problem) return setError(`${file.name}: ${problem}`);
      if (next.length >= MAX_DOCUMENTS_PER_RECORD) return setError(`At most ${MAX_DOCUMENTS_PER_RECORD} files per record`);
      next.push(file);
    }
    setError(null);
    onChange(next);
    if (input.current) input.current.value = "";
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" onClick={() => input.current?.click()}><Upload /> Choose files</Button>
        <input ref={input} type="file" accept="application/pdf,image/jpeg,image/png" multiple hidden onChange={(e) => add(e.target.files)} aria-label="Choose offer letter or supporting files" />
        <span className="text-xs text-muted-foreground">PDF, JPEG or PNG, up to 5 MB each</span>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {files.length > 0 && (
        <ul className="divide-y rounded-md border">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2 px-3 py-1.5">
              <span className="flex min-w-0 items-center gap-2"><FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden /><span className="truncate text-sm">{f.name}</span><span className="shrink-0 text-xs text-muted-foreground">{formatBytes(f.size)}</span></span>
              <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${f.name}`} onClick={() => onChange(files.filter((_, j) => j !== i))}><X /></Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Documents of a saved record, with upload and removal where the server allows it (it re-checks every request). */
export function DocumentManager({ placementId, documents, canEdit }: { placementId: string; documents: DocumentView[]; canEdit: boolean }) {
  const router = useRouter();
  const [queue, setQueue] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<DocumentView | null>(null);
  const active = documents.filter((d) => !d.removedAt);
  const retired = documents.filter((d) => d.removedAt);

  async function upload() {
    setBusy(true);
    const failed = await uploadFiles(`/api/v1/placements/${placementId}/documents`, queue);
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
      await apiRequest(`/api/v1/placement-documents/${removing.id}`, "DELETE");
      toast.success("Document removed. It stays in the record's history.");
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
      <DocumentList documents={active} action={canEdit ? (d) => <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${d.fileName}`} onClick={() => setRemoving(d)}><Trash2 /></Button> : undefined} />
      {retired.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">Earlier documents ({retired.length})</summary>
          <div className="mt-2"><DocumentList documents={retired} /></div>
        </details>
      )}
      {canEdit && (
        <div className="space-y-2">
          <FileQueue files={queue} onChange={setQueue} />
          {queue.length > 0 && <Button type="button" onClick={upload} disabled={busy}>{busy && <Loader2 className="animate-spin" />} Upload {queue.length} file{queue.length === 1 ? "" : "s"}</Button>}
          <p className="text-xs text-muted-foreground">Offer documents are private. Adding or removing one sends a verified record back for verification unless you may verify it.</p>
        </div>
      )}
      <ConfirmDialog open={!!removing} onOpenChange={(v) => !v && setRemoving(null)} title="Remove this document?" description={`${removing?.fileName ?? "The document"} will no longer be listed as current evidence. The file is kept in the record's history.`} confirmLabel="Remove" destructive pending={busy} onConfirm={remove} />
    </div>
  );
}
