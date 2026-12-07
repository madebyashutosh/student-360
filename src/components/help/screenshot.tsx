import { ImageIcon } from "lucide-react";
import Image from "next/image";
import type { ScreenshotSpec } from "@/modules/help/types";

/**
 * A screenshot slot with a fixed 16:9 area, so the layout is identical before and after an image is
 * added. Without `src` it renders a quiet placeholder; with `src` it renders the image.
 * To add one: save the file under `public/help/screenshots/` and set `src` + `alt` on the content entry.
 */
export function Screenshot({ title, caption, alt, src }: ScreenshotSpec) {
  const remote = !!src && /^https?:\/\//.test(src);
  return (
    <figure className="max-w-2xl space-y-1.5">
      <div className="relative aspect-video overflow-hidden rounded-lg border bg-muted/40">
        {src ? (
          <Image
            src={src}
            alt={alt}
            fill
            sizes="(min-width: 1024px) 42rem, 100vw"
            unoptimized={remote}
            className="object-cover object-top"
          />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 p-4 text-center">
            <ImageIcon aria-hidden className="size-5 text-muted-foreground" />
            {title && <span className="text-xs font-medium">{title}</span>}
            <span className="text-xs text-muted-foreground">Screenshot coming soon</span>
          </div>
        )}
      </div>
      <figcaption className="text-xs text-muted-foreground">
        {title && src && <span className="font-medium text-foreground">{title}. </span>}
        {caption}
        {!src && <span className="sr-only"> (screenshot not yet available)</span>}
      </figcaption>
    </figure>
  );
}
