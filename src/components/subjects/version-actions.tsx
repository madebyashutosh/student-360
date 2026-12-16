"use client";

import { DeleteImpactDialog } from "@/components/shared/delete-impact-dialog";
import { Archive, FilePlus2, Send, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import type { VersionDetail, VersionRow } from "@/modules/subjects/shared";

const errorOf = (e: unknown, fallback: string) => (e instanceof ApiClientError ? e.message : fallback);

/** Start a new draft: blank, or a revision copied from an existing version. */
export function NewVersionButton({ subjectId, basedOn, label, disabled }: { subjectId: string; basedOn?: VersionRow; label?: string; disabled?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const create = async () => {
    setBusy(true);
    try {
      const v = await apiRequest<VersionDetail>(`/api/v1/subjects/${subjectId}/lecture-plan-versions`, "POST", basedOn ? { basedOnVersionId: basedOn.id } : {});
      toast.success(`Draft version ${v.version} created`);
      router.push(`/subjects/${subjectId}?tab=plans&version=${v.id}`);
    } catch (e) { toast.error(errorOf(e, "Could not create the version.")); }
    finally { setBusy(false); }
  };
  return (
    <Button size="sm" variant={basedOn ? "outline" : "default"} onClick={create} disabled={busy || disabled}>
      <FilePlus2 /> {label ?? (basedOn ? `Revise v${basedOn.version}` : "New version")}
    </Button>
  );
}

/** Publish, archive or discard a version. Published content is never edited, only superseded. */
export function VersionLifecycle({ version, can }: { version: Pick<VersionRow, "id" | "subjectId" | "status" | "version" | "changeSummary">; can: { publish: boolean; archive: boolean } }) {
  const router = useRouter();
  const [action, setAction] = useState<"publish" | "archive" | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const [summary, setSummary] = useState(version.changeSummary ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    if (!action) return;
    setPending(true); setError(null);
    try {
      const base = `/api/v1/subjects/lecture-plan-versions/${version.id}`;
      if (action === "publish") await apiRequest(`${base}/publish`, "POST", { changeSummary: summary });
      else await apiRequest(`${base}/archive`, "POST");
      toast.success(action === "publish" ? `Version ${version.version} published` : "Version archived");
      setAction(null);
      router.refresh();
    } catch (e) { setError(errorOf(e, "The change could not be saved.")); }
    finally { setPending(false); }
  };

  return (
    <>
      {version.status === "DRAFT" && can.publish && <Button size="sm" onClick={() => setAction("publish")}><Send /> Publish</Button>}
      {version.status === "DRAFT" && can.publish && <Button size="sm" variant="outline" onClick={() => setDiscarding(true)}><Trash2 /> Discard draft</Button>}
      {version.status === "PUBLISHED" && can.archive && <Button size="sm" variant="outline" onClick={() => setAction("archive")}><Archive /> Archive</Button>}
      <Dialog open={action === "publish"} onOpenChange={(o) => !pending && !o && setAction(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Publish version {version.version}?</DialogTitle>
            <DialogDescription>The published content becomes read-only and replaces the current published version, which is archived. Later changes need a new version.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="pub-summary">What changed</Label>
            <Textarea id="pub-summary" value={summary} onChange={(e) => setSummary(e.target.value)} />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setAction(null)} disabled={pending}>Cancel</Button>
            <Button onClick={run} disabled={pending}>{pending ? "Publishing…" : "Publish"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={action === "archive"} onOpenChange={(o) => !o && setAction(null)} pending={pending} destructive
        title="Archive this published version?"
        description="The subject will have no published plan until another version is published. Section plans already created keep their copy."
        confirmLabel="Archive" onConfirm={run}
      />
      {discarding && (
        <DeleteImpactDialog
          open
          onOpenChange={(o) => !o && setDiscarding(false)}
          target={{ type: "lecture_plan_version", id: version.id, kindLabel: "Draft", name: `version ${version.version}` }}
          deleteUrl={`/api/v1/subjects/lecture-plan-versions/${version.id}`}
          successMessage="Draft discarded"
          simpleDescription="The draft is deleted. Published versions are not affected."
          onDeleted={() => router.push(`/subjects/${version.subjectId}?tab=plans`)}
        />
      )}
    </>
  );
}
