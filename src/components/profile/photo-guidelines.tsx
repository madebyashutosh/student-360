import { Check, X } from "lucide-react";
import { PHOTO_RULES } from "@/modules/users/photo-rules";

/** Illustrated example of a well-framed photograph: centred face, head and shoulders, space above. */
function FramingIllustration() {
  return (
    <svg viewBox="0 0 120 120" role="img" aria-label="Example framing: one person, face centred, head and shoulders visible, small space above the head" className="size-28 shrink-0 rounded-lg border bg-muted">
      <rect x="1" y="1" width="118" height="118" rx="3" className="fill-none stroke-border" strokeDasharray="4 3" />
      <line x1="60" y1="6" x2="60" y2="114" className="stroke-informational" strokeWidth="0.75" strokeDasharray="2 3" />
      <circle cx="60" cy="52" r="20" className="fill-muted-foreground/50" />
      <path d="M20 118c0-26 18-38 40-38s40 12 40 38z" className="fill-muted-foreground/50" />
      <path d="M44 12h32" className="stroke-informational" strokeWidth="1" markerStart="" />
      <line x1="44" y1="12" x2="44" y2="16" className="stroke-informational" strokeWidth="1" />
      <line x1="76" y1="12" x2="76" y2="16" className="stroke-informational" strokeWidth="1" />
      <text x="60" y="26" textAnchor="middle" className="fill-informational text-[6px]">space above</text>
    </svg>
  );
}

const DO = [
  "One person, facing the camera",
  "Head and shoulders, full head visible",
  "Face centred with space above the head",
  "Plain, neutral or uncluttered background",
  "Clear, even lighting and a sharp image",
];
const DONT = [
  "Group photographs",
  "Cropped forehead or chin",
  "Full-body or distant shots",
  "Strong shadows or backlighting",
];

export function PhotoGuidelines() {
  return (
    <div className="space-y-3 rounded-lg border bg-card p-4 text-sm">
      <div>
        <p className="font-semibold">Profile photo</p>
        <p className="text-xs text-muted-foreground">
          Recommended: {PHOTO_RULES.outputDimension} × {PHOTO_RULES.outputDimension} px · Square image
        </p>
        <p className="text-xs text-muted-foreground">JPG, PNG or WebP · Maximum 5 MB</p>
      </div>
      <p className="text-muted-foreground">
        Upload a clear, front-facing photograph. Keep your face centered, with your head and shoulders visible. A square
        image works best.
      </p>
      <div className="flex gap-4">
        <FramingIllustration />
        <dl className="grid flex-1 content-start gap-1 text-xs">
          <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Recommended</dt><dd>512 × 512 px</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Minimum</dt><dd>{PHOTO_RULES.minDimension} × {PHOTO_RULES.minDimension} px</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Maximum</dt><dd>{PHOTO_RULES.maxDimension} × {PHOTO_RULES.maxDimension} px</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-muted-foreground">File size</dt><dd>5 MB max</dd></div>
        </dl>
      </div>
      <ul className="space-y-1 text-xs">
        {DO.map((t) => (
          <li key={t} className="flex gap-1.5"><Check aria-hidden className="mt-0.5 size-3.5 shrink-0 text-success" />{t}</li>
        ))}
        {DONT.map((t) => (
          <li key={t} className="flex gap-1.5 text-muted-foreground"><X aria-hidden className="mt-0.5 size-3.5 shrink-0 text-destructive" />Avoid: {t.toLowerCase()}</li>
        ))}
      </ul>
    </div>
  );
}
