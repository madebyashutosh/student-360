import type { Status } from "@/components/shared/status-badge";
import type { Tone } from "@/modules/dashboard/shared";

export const toneStatus = (tone: Tone | undefined): Status => tone ?? "neutral";

/** Semantic bar / text colours per tone. */
export const TONE_BAR: Record<Tone, string> = {
  success: "bg-success/55",
  warning: "bg-warning/55",
  error: "bg-destructive/55",
  info: "bg-informational/45",
  neutral: "bg-muted-foreground/35",
};

/** Small solid marker for tone next to a label; the text itself stays neutral. */
export const TONE_DOT: Record<Tone, string> = {
  success: "bg-success/70",
  warning: "bg-warning/70",
  error: "bg-destructive/70",
  info: "bg-informational/60",
  neutral: "bg-muted-foreground/40",
};

export const TONE_TEXT: Record<Tone, string> = {
  success: "text-success",
  warning: "text-warning",
  error: "text-destructive",
  info: "text-informational",
  neutral: "text-muted-foreground",
};
