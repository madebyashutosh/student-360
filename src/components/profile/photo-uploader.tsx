"use client";

import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { FormMessage } from "@/components/shared/form-message";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { apiRequest } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import { PHOTO_ACCEPT, PHOTO_RULES } from "@/modules/users/photo-rules";
import { PhotoCropper } from "./photo-cropper";
import { PhotoGuidelines } from "./photo-guidelines";

/** Upload with progress. fetch cannot report upload progress, so this uses XHR. */
export function uploadPhoto(userId: string, blob: Blob, onProgress?: (pct: number) => void): Promise<{ image: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/v1/users/${userId}/photo`);
    xhr.setRequestHeader("Content-Type", blob.type || "application/octet-stream");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(Math.round((e.loaded / e.total) * 100));
    xhr.onerror = () => reject(new Error("Network error. Check your connection and try again."));
    xhr.onload = () => {
      let body: { data?: { image: string }; error?: { message?: string } } | null = null;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        /* non-JSON error page */
      }
      if (xhr.status >= 200 && xhr.status < 300 && body?.data) resolve(body.data);
      else reject(new Error(body?.error?.message ?? "Upload failed"));
    };
    xhr.send(blob);
  });
}

type Props = {
  name: string;
  image?: string | null;
  disabled?: boolean;
  showGuidelines?: boolean;
} & (
  | { userId: string; onPendingChange?: undefined }
  /** Create flow: no account exists yet, so the chosen photo is handed to the parent and uploaded after creation. */
  | { userId?: undefined; onPendingChange: (blob: Blob | null) => void }
);

export function ProfilePhotoUploader(props: Props) {
  const { name, image, disabled, showGuidelines = true } = props;
  const router = useRouter();
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [localPreview, setLocalPreview] = useState<string | null>(null);

  useEffect(() => () => void (localPreview && URL.revokeObjectURL(localPreview)), [localPreview]);

  const busy = progress !== null || removing;
  const shownImage = localPreview ?? image;

  function choose(selected: File | undefined) {
    setError(null);
    if (!selected) return;
    if (!(PHOTO_RULES.mimeTypes as readonly string[]).includes(selected.type)) {
      setError("Unsupported file type. Choose a JPEG, PNG or WebP image.");
      return;
    }
    if (selected.size > PHOTO_RULES.maxBytes) {
      setError("This file is larger than 5 MB. Choose a smaller photo.");
      return;
    }
    const probe = new Image();
    const url = URL.createObjectURL(selected);
    probe.onload = () => {
      URL.revokeObjectURL(url);
      if (Math.min(probe.naturalWidth, probe.naturalHeight) < PHOTO_RULES.minDimension) {
        setError(`The photo is too small. It must be at least ${PHOTO_RULES.minDimension} × ${PHOTO_RULES.minDimension} px.`);
      } else setFile(selected);
    };
    probe.onerror = () => {
      URL.revokeObjectURL(url);
      setError("This file could not be read as an image.");
    };
    probe.src = url;
  }

  async function onCropped(blob: Blob) {
    setFile(null);
    if (props.userId === undefined) {
      setLocalPreview(URL.createObjectURL(blob));
      props.onPendingChange(blob);
      return;
    }
    setProgress(0);
    try {
      await uploadPhoto(props.userId, blob, setProgress);
      toast.success("Profile photo updated");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
      toast.error("Photo upload failed");
    } finally {
      setProgress(null);
    }
  }

  async function remove() {
    if (props.userId === undefined) {
      setLocalPreview(null);
      props.onPendingChange(null);
      setConfirmRemove(false);
      return;
    }
    setRemoving(true);
    try {
      await apiRequest(`/api/v1/users/${props.userId}/photo`, "DELETE");
      toast.success("Profile photo removed");
      setConfirmRemove(false);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not remove photo");
    } finally {
      setRemoving(false);
    }
  }

  return (
    <div className={cn("grid gap-4", showGuidelines && "md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]")}>
      <div className="space-y-3">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled && !busy) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (!disabled && !busy) choose(e.dataTransfer.files[0]);
          }}
          className={cn(
            "flex flex-col items-center gap-3 rounded-lg border border-dashed p-5 text-center transition-colors",
            dragging && "border-informational bg-informational/10",
          )}
        >
          <div className="flex items-end gap-4">
            <UserAvatar name={name || "?"} image={shownImage} className="size-24 text-2xl" />
            <div className="flex flex-col items-center gap-1">
              <UserAvatar name={name || "?"} image={shownImage} className="size-8" />
              <span className="text-[0.6875rem] text-muted-foreground">As shown in lists</span>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">Drag a photo here, or choose a file</p>
          <input
            ref={input}
            id={inputId}
            type="file"
            accept={PHOTO_ACCEPT}
            className="sr-only"
            disabled={disabled || busy}
            onChange={(e) => {
              choose(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <div className="flex flex-wrap justify-center gap-2">
            <Button type="button" size="sm" variant="outline" disabled={disabled || busy} onClick={() => input.current?.click()}>
              {busy && progress !== null ? <Loader2 className="animate-spin" /> : <ImagePlus />}
              {shownImage ? "Replace photo" : "Upload photo"}
            </Button>
            {shownImage && (
              <Button type="button" size="sm" variant="ghost" disabled={disabled || busy} onClick={() => setConfirmRemove(true)}>
                <Trash2 /> Remove
              </Button>
            )}
          </div>
          {progress !== null && (
            <div className="w-full max-w-xs space-y-1" role="status" aria-live="polite">
              <Progress value={progress} aria-label="Upload progress" />
              <p className="text-xs text-muted-foreground">Uploading… {progress}%</p>
            </div>
          )}
        </div>
        {error && <FormMessage>{error}</FormMessage>}
        {props.userId === undefined && localPreview && (
          <p className="text-xs text-muted-foreground">The photo is uploaded when the student is created.</p>
        )}
      </div>
      {showGuidelines && <PhotoGuidelines />}

      <PhotoCropper file={file} onCancel={() => setFile(null)} onConfirm={onCropped} />
      <ConfirmDialog
        open={confirmRemove}
        onOpenChange={setConfirmRemove}
        title="Remove profile photo?"
        description="Initials will be shown instead. You can upload a new photo at any time."
        confirmLabel="Remove"
        destructive
        pending={removing}
        onConfirm={remove}
      />
    </div>
  );
}
