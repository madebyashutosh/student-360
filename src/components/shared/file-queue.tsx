"use client";

import { FileText, Upload, X } from "lucide-react";
import { useRef, useState } from "react";
import { checkFile } from "@/components/events/document-manager";
import { Button } from "@/components/ui/button";
import { ApiClientError, apiUpload } from "@/lib/api/client";

const formatBytes = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/** Uploads one file at a time with optional extra form fields; returns messages for the files that failed. */
export async function uploadFiles(url: string, files: File[], fields: Record<string, string> = {}): Promise<string[]> {
  const failed: string[] = [];
  for (const file of files) {
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.set(k, v);
    form.set("file", file);
    try {
      await apiUpload(url, form);
    } catch (err) {
      failed.push(`${file.name}: ${err instanceof ApiClientError ? err.message : "upload failed"}`);
    }
  }
  return failed;
}

/** Files chosen in a form, uploaded after the record is saved. The server re-validates type, size and content. */
export function FileQueue({ files, onChange, max, label }: { files: File[]; onChange: (f: File[]) => void; max: number; label: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  function add(list: FileList | null) {
    if (!list) return;
    const next = [...files];
    for (const file of Array.from(list)) {
      const problem = checkFile(file);
      if (problem) return setError(`${file.name}: ${problem}`);
      if (next.length >= max) return setError(`At most ${max} file${max === 1 ? "" : "s"}`);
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
        <input ref={input} type="file" accept="application/pdf,image/jpeg,image/png" multiple hidden onChange={(e) => add(e.target.files)} aria-label={label} />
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
