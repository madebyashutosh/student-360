"use client";

import { Loader2, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/mentoring/form-parts";
import { FileQueue } from "@/components/shared/file-queue";
import { Button } from "@/components/ui/button";
import { apiUpload } from "@/lib/api/client";
import { MAX_RESPONSE_FILES } from "@/modules/conduct/shared";
import { errorMessage } from "./conduct-ui";

/**
 * The student's response. It is recorded once, with its own timestamp, and cannot be edited afterwards, so the form says
 * so before submission.
 */
export function ResponseForm({ caseId }: { caseId: string }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (body.trim().length < 10) return setError("Write your response in at least 10 characters");
    setError(undefined);
    setBusy(true);
    try {
      const form = new FormData();
      form.set("body", body);
      for (const f of files) form.append("file", f);
      await apiUpload(`/api/v1/conduct/my-cases/${caseId}/response`, form);
      toast.success("Your response has been submitted.");
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err, "Your response could not be submitted"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-3 p-4" onSubmit={(e) => { e.preventDefault(); void submit(); }} noValidate>
      <TextField id="cd-response" label="Your response" value={body} onChange={setBody} rows={8} maxLength={5000} error={error} hint="Explain your account of the matter. You can attach supporting documents." />
      <div className="space-y-1.5">
        <p className="text-sm font-medium">Supporting documents (optional)</p>
        <FileQueue files={files} onChange={setFiles} max={MAX_RESPONSE_FILES} label="Choose supporting files" />
      </div>
      <p className="text-xs text-muted-foreground">Once submitted, your response is recorded with the time you sent it and cannot be edited. If you need to add something, the reviewer can ask you for more information.</p>
      <div className="flex justify-end"><Button type="submit" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Send />} Submit response</Button></div>
    </form>
  );
}
