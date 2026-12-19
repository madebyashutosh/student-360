"use client";

import { FileText, Loader2, Trash2, Upload, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ApiClientError, apiRequest, apiUpload } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import { DOCUMENT_KINDS, DOCUMENT_KIND_LABELS, MAX_DOCUMENTS_PER_RECORD, type DocumentView, type EventDocumentKind } from "@/modules/events/shared";
import { DocumentList, errorMessage, formatBytes } from "./events-ui";

const ACCEPT = "application/pdf,image/jpeg,image/png";
const MAX_BYTES = 5 * 1024 * 1024;

/** The server re-validates type, size and file signature; this only spares the round trip. */
export function checkFile(file: File): string | null {
  if (!ACCEPT.split(",").includes(file.type)) return "Only PDF, JPEG or PNG files are accepted";
  if (file.size > MAX_BYTES) return "The file must be 5 MB or smaller";
  if (file.size === 0) return "The file is empty";
  return null;
}

export interface PendingFile {
  file: File;
  kind: EventDocumentKind;
}

export async function uploadFiles(url: string, files: PendingFile[]): Promise<string[]> {
  const failed: string[] = [];
  for (const { file, kind } of files) {
    const form = new FormData();
    form.set("file", file);
    form.set("kind", kind);
    try {
      await apiUpload(url, form);
    } catch (err) {
      failed.push(`${file.name}: ${errorMessage(err, "upload failed")}`);
    }
  }
  return failed;
}

function KindSelect({ value, onChange, kinds, id }: { value: EventDocumentKind; onChange: (k: EventDocumentKind) => void; kinds: readonly EventDocumentKind[]; id?: string }) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as EventDocumentKind)}>
      <SelectTrigger id={id} className="w-56" aria-label="Document type"><SelectValue /></SelectTrigger>
      <SelectContent>{kinds.map((k) => <SelectItem key={k} value={k}>{DOCUMENT_KIND_LABELS[k]}</SelectItem>)}</SelectContent>
    </Select>
  );
}

/** Files chosen in a form, uploaded after the record is saved. */
export function FileQueue({ files, onChange, kinds = DOCUMENT_KINDS, defaultKind = "CERTIFICATE" }: { files: PendingFile[]; onChange: (f: PendingFile[]) => void; kinds?: readonly EventDocumentKind[]; defaultKind?: EventDocumentKind }) {
  const input = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<EventDocumentKind>(defaultKind);
  const [error, setError] = useState<string | null>(null);

  function add(list: FileList | null) {
    if (!list) return;
    const next = [...files];
    for (const file of Array.from(list)) {
      const problem = checkFile(file);
      if (problem) return setError(`${file.name}: ${problem}`);
      if (next.length >= MAX_DOCUMENTS_PER_RECORD) return setError(`At most ${MAX_DOCUMENTS_PER_RECORD} files per record`);
      next.push({ file, kind });
    }
    setError(null);
    onChange(next);
    if (input.current) input.current.value = "";
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <KindSelect value={kind} onChange={setKind} kinds={kinds} />
        <Button type="button" variant="outline" onClick={() => input.current?.click()}><Upload /> Choose files</Button>
        <input ref={input} type="file" accept={ACCEPT} multiple hidden onChange={(e) => add(e.target.files)} aria-label="Choose certificate or supporting files" />
        <span className="text-xs text-muted-foreground">PDF, JPEG or PNG, up to 5 MB each</span>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {files.length > 0 && (
        <ul className="divide-y rounded-md border">
          {files.map((f, i) => (
            <li key={`${f.file.name}-${i}`} className="flex items-center justify-between gap-2 px-3 py-1.5">
              <span className="flex min-w-0 items-center gap-2"><FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden /><span className="truncate text-sm">{f.file.name}</span><span className="shrink-0 text-xs text-muted-foreground">{DOCUMENT_KIND_LABELS[f.kind]} · {formatBytes(f.file.size)}</span></span>
              <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${f.file.name}`} onClick={() => onChange(files.filter((_, j) => j !== i))}><X /></Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Documents of a saved record, with upload and removal where the server allows it (it re-checks every request). */
export function DocumentManager({ uploadUrl, documents, canEdit, kinds = DOCUMENT_KINDS, defaultKind = "CERTIFICATE", note, className }: { uploadUrl: string; documents: DocumentView[]; canEdit: boolean; kinds?: readonly EventDocumentKind[]; defaultKind?: EventDocumentKind; note?: string; className?: string }) {
  const router = useRouter();
  const [queue, setQueue] = useState<PendingFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<DocumentView | null>(null);
  const active = documents.filter((d) => !d.removedAt);
  const retired = documents.filter((d) => d.removedAt);

  async function upload() {
    setBusy(true);
    const failed = await uploadFiles(uploadUrl, queue);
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
      await apiRequest(`/api/v1/event-documents/${removing.id}`, "DELETE");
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
    <div className={cn("space-y-3", className)}>
      <DocumentList documents={active} action={canEdit ? (d) => <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${d.fileName}`} onClick={() => setRemoving(d)}><Trash2 /></Button> : undefined} />
      {retired.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">Earlier documents ({retired.length})</summary>
          <div className="mt-2"><DocumentList documents={retired} /></div>
        </details>
      )}
      {canEdit && (
        <div className="space-y-2">
          <FileQueue files={queue} onChange={setQueue} kinds={kinds} defaultKind={defaultKind} />
          {queue.length > 0 && <Button type="button" onClick={upload} disabled={busy}>{busy && <Loader2 className="animate-spin" />} Upload {queue.length} file{queue.length === 1 ? "" : "s"}</Button>}
          {note && <p className="text-xs text-muted-foreground">{note}</p>}
        </div>
      )}
      <ConfirmDialog open={!!removing} onOpenChange={(v) => !v && setRemoving(null)} title="Remove this document?" description={`${removing?.fileName ?? "The document"} will no longer be listed as current evidence. The file is kept in the record's history.`} confirmLabel="Remove" destructive pending={busy} onConfirm={remove} />
    </div>
  );
}

export { ApiClientError };
