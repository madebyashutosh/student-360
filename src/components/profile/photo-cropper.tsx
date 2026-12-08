"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PHOTO_RULES } from "@/modules/users/photo-rules";

const VIEW = 280;

/** Square crop with drag-to-position and zoom. Outputs a 512 × 512 JPEG blob. */
export function PhotoCropper({
  file,
  onCancel,
  onConfirm,
}: {
  file: File | null;
  onCancel: () => void;
  onConfirm: (blob: Blob) => void;
}) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const el = new Image();
    el.onload = () => {
      setImg(el);
      setZoom(1);
      setOffset({ x: 0, y: 0 });
    };
    el.src = url;
    return () => {
      URL.revokeObjectURL(url);
      setImg(null);
    };
  }, [file]);

  // Scale at zoom 1: the shorter side exactly fills the square.
  const base = img ? VIEW / Math.min(img.naturalWidth, img.naturalHeight) : 1;
  const scale = base * zoom;
  const clamp = (o: { x: number; y: number }) => {
    if (!img) return o;
    const maxX = Math.max(0, (img.naturalWidth * scale - VIEW) / 2);
    const maxY = Math.max(0, (img.naturalHeight * scale - VIEW) / 2);
    return { x: Math.min(maxX, Math.max(-maxX, o.x)), y: Math.min(maxY, Math.max(-maxY, o.y)) };
  };
  const pos = clamp(offset);

  function exportBlob() {
    if (!img) return;
    const out = PHOTO_RULES.outputDimension;
    const canvas = document.createElement("canvas");
    canvas.width = out;
    canvas.height = out;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const ratio = out / VIEW;
    const w = img.naturalWidth * scale * ratio;
    const h = img.naturalHeight * scale * ratio;
    ctx.drawImage(img, (out - w) / 2 + pos.x * ratio, (out - h) / 2 + pos.y * ratio, w, h);
    canvas.toBlob((b) => b && onConfirm(b), "image/jpeg", 0.92);
  }

  return (
    <Dialog open={!!file} onOpenChange={(v) => !v && onCancel()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Position your photo</DialogTitle>
          <DialogDescription>Drag to centre your face, then adjust the zoom. Head and shoulders should be visible.</DialogDescription>
        </DialogHeader>
        <div
          role="application"
          aria-label="Photo crop area. Drag, or use the arrow keys, to reposition."
          tabIndex={0}
          className="relative mx-auto touch-none overflow-hidden rounded-lg border bg-muted focus-visible:ring-2 focus-visible:ring-ring"
          style={{ width: VIEW, height: VIEW }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { x: e.clientX, y: e.clientY, ox: pos.x, oy: pos.y };
          }}
          onPointerMove={(e) => {
            if (drag.current) setOffset({ x: drag.current.ox + e.clientX - drag.current.x, y: drag.current.oy + e.clientY - drag.current.y });
          }}
          onPointerUp={() => (drag.current = null)}
          onKeyDown={(e) => {
            const step = 10;
            const d = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
            if (d) {
              e.preventDefault();
              setOffset(clamp({ x: pos.x + d[0], y: pos.y + d[1] }));
            }
          }}
        >
          {img && (
            // eslint-disable-next-line @next/next/no-img-element -- local blob preview, not optimizable
            <img
              src={img.src}
              alt=""
              draggable={false}
              className="absolute max-w-none select-none"
              style={{
                width: img.naturalWidth * scale,
                height: img.naturalHeight * scale,
                left: (VIEW - img.naturalWidth * scale) / 2 + pos.x,
                top: (VIEW - img.naturalHeight * scale) / 2 + pos.y,
              }}
            />
          )}
          <div aria-hidden className="pointer-events-none absolute inset-0 rounded-full border-2 border-dashed border-white/80 shadow-[0_0_0_999px_rgb(0_0_0/0.35)]" />
        </div>
        <div className="flex items-center gap-3">
          <label htmlFor="photo-zoom" className="text-xs font-medium">Zoom</label>
          <input
            id="photo-zoom"
            type="range"
            min={1}
            max={3}
            step={0.01}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            className="w-full accent-primary"
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>Cancel</Button>
          <Button onClick={exportBlob} disabled={!img}>Use photo</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
