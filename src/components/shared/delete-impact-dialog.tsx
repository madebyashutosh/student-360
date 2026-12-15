"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import type { DeletionPreview, DeletionResourceType } from "@/lib/deletion";

export interface DeleteImpactTarget {
  type: DeletionResourceType;
  id: string;
  /** Human-readable kind, e.g. "Section". */
  kindLabel: string;
  /** Name shown in the title, e.g. "CSE-A". */
  name: string;
  /** Needed by planned sessions: the plan they belong to. */
  parentId?: string;
}

interface Props<T> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: DeleteImpactTarget;
  /** The DELETE endpoint of the resource. The confirmation travels in the request body. */
  deleteUrl: string;
  /** Receives the response of the DELETE request (e.g. an updated parent). */
  onDeleted: (result: T) => void;
  /** Overrides the default "<Kind> deleted" toast, e.g. "Draft discarded". */
  successMessage?: string;
  /** Shown instead of the cascade warning when nothing depends on the record. */
  simpleDescription?: string;
}

function isStaleImpact(err: unknown): err is ApiClientError & { details: { preview?: DeletionPreview } } {
  if (!(err instanceof ApiClientError) || err.status !== 409) return false;
  const reason = (err.details as { reason?: string } | undefined)?.reason;
  return reason === "IMPACT_CHANGED" || reason === "CONFIRMATION_REQUIRED";
}

/**
 * Deletion confirmation shared by every module. The impact is always fetched from the server; a record with
 * dependants needs an acknowledgement and the typed phrase, a record without them gets a plain confirmation.
 */
export function DeleteImpactDialog<T = unknown>(props: Props<T>) {
  // Mounted only while open, so every opening starts from a fresh preview and an empty confirmation.
  return props.open ? <DeleteImpactBody {...props} /> : null;
}

function DeleteImpactBody<T>({ onOpenChange, target, deleteUrl, onDeleted, successMessage, simpleDescription }: Props<T>) {
  const [preview, setPreview] = useState<DeletionPreview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [typed, setTyped] = useState("");
  const [pending, setPending] = useState(false);
  const [reloads, setReloads] = useState(0);
  const checkId = useId();
  const inputId = useId();

  useEffect(() => {
    let stale = false;
    const query = target.parentId ? `?parentId=${target.parentId}` : "";
    apiRequest<DeletionPreview>(`/api/v1/deletion-impact/${target.type}/${target.id}${query}`, "GET")
      .then((p) => { if (!stale) setPreview(p); })
      .catch((e) => { if (!stale) setLoadError(e instanceof Error ? e.message : "Could not load what this deletion affects."); });
    return () => { stale = true; };
  }, [target.type, target.id, target.parentId, reloads]);

  const detailed = !!preview?.requiresAcknowledgement;
  const blocked = (preview?.blockers.length ?? 0) > 0;
  const phrase = preview?.confirmationPhrase ?? "DELETE";
  const confirmed = !detailed || (acknowledged && typed === phrase);
  const canDelete = !!preview && !blocked && confirmed && !pending;

  async function submit() {
    if (!preview || !canDelete) return;
    setPending(true);
    setError(null);
    try {
      const result = await apiRequest<T>(deleteUrl, "DELETE", detailed ? { acknowledged: true, confirmation: typed, impactToken: preview.impactToken } : undefined);
      toast.success(successMessage ?? `${target.kindLabel} deleted`);
      onOpenChange(false);
      onDeleted(result);
    } catch (e) {
      if (isStaleImpact(e)) {
        // The affected records changed: the old acknowledgement no longer applies.
        setAcknowledged(false); setTyped(""); setChanged(true);
        if (e.details.preview) setPreview(e.details.preview); else setReloads((n) => n + 1);
      } else {
        setError(e instanceof Error ? e.message : "The record could not be deleted.");
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <AlertDialog open onOpenChange={(v) => !pending && onOpenChange(v)}>
      <AlertDialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <AlertDialogHeader>
          <AlertDialogTitle>{detailed ? `Delete ${target.kindLabel}: ${target.name}` : `Delete ${target.kindLabel.toLowerCase()}?`}</AlertDialogTitle>
          <AlertDialogDescription>
            {!preview && !loadError && "Checking what this deletion affects…"}
            {loadError && "The impact of this deletion could not be calculated, so it cannot proceed."}
            {preview && !detailed && !blocked && (simpleDescription ?? `${target.name} will be permanently deleted. Nothing else is deleted with it.`)}
            {preview && detailed && !blocked && `Warning: deleting this ${target.kindLabel.toLowerCase()} will also permanently delete the following associated resources.`}
            {preview && blocked && `${target.name} cannot be deleted while other records depend on it.`}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {!preview && !loadError && <div className="flex justify-center py-4" role="status" aria-label="Loading"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>}
        {loadError && (
          <Alert variant="destructive"><AlertTitle>Could not check the impact</AlertTitle><AlertDescription>{loadError}</AlertDescription></Alert>
        )}

        {changed && (
          <Alert variant="warning" role="alert">
            <AlertTitle>The affected records changed</AlertTitle>
            <AlertDescription>The list below is up to date. Review it and confirm again.</AlertDescription>
          </Alert>
        )}

        {preview && blocked && (
          <Alert variant="destructive" role="alert">
            <AlertTitle>Deletion is restricted</AlertTitle>
            <AlertDescription>
              <span className="block">These records refer to it and must be removed or reassigned first. Deactivating or archiving keeps the history.</span>
              <ul className="mt-1 list-disc pl-4">
                {preview.blockers.map((b) => <li key={b.label}>{b.label}: {b.count.toLocaleString()}</li>)}
              </ul>
            </AlertDescription>
          </Alert>
        )}

        {preview && detailed && (
          <div className="rounded-lg border">
            <div className="max-h-60 overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow><TableHead>Resource</TableHead><TableHead className="text-right">Records affected</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {preview.impact.map((row) => (
                    <TableRow key={row.resourceType}>
                      <TableCell>{row.label}</TableCell>
                      <TableCell className="text-right tabular-nums">{row.count.toLocaleString()}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter>
                  <TableRow>
                    <TableCell className="font-semibold">Total affected records</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">{preview.totalAffectedRecords.toLocaleString()}</TableCell>
                  </TableRow>
                </TableFooter>
              </Table>
            </div>
          </div>
        )}

        {preview && detailed && !blocked && (
          <div className="space-y-3">
            <div className="flex items-start gap-2">
              <Checkbox id={checkId} checked={acknowledged} onCheckedChange={(v) => setAcknowledged(v === true)} disabled={pending} />
              <Label htmlFor={checkId} className="text-sm leading-snug font-normal">I understand that deleting this resource will also delete the associated records listed above.</Label>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={inputId} className="text-sm font-normal">Type <span className="font-mono font-semibold">{phrase}</span> to confirm this action.</Label>
              <Input id={inputId} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} disabled={pending} aria-invalid={typed.length > 0 && typed !== phrase} />
            </div>
          </div>
        )}

        {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}

        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          {loadError && <Button variant="outline" onClick={() => { setLoadError(null); setReloads((n) => n + 1); }}>Retry</Button>}
          <Button variant="destructive" onClick={() => void submit()} disabled={!canDelete}>
            {pending && <Loader2 className="animate-spin" />}
            {blocked ? "Not allowed" : "Delete"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
