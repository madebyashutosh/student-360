import type { Status } from "@/components/shared/status-badge";
import type { Tone } from "@/modules/dashboard/shared";

export const toneStatus = (tone: Tone | undefined): Status => tone ?? "neutral";

/** Semantic bar / text colours per tone. */
export const TONE_BAR: Record<Tone, string> = {
  success: "bg-success",
  warning: "bg-warning",
  error: "bg-destructive",
  info: "bg-informational",
  neutral: "bg-muted-foreground/60",
};

export const TONE_TEXT: Record<Tone, string> = {
  success: "text-success",
  warning: "text-warning",
  error: "text-destructive",
  info: "text-informational",
  neutral: "text-muted-foreground",
};
