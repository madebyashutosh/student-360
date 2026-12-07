import {
  CircleAlertIcon,
  CircleCheckIcon,
  ClockIcon,
  InfoIcon,
  MinusCircleIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

const STATUS = {
  success: { icon: CircleCheckIcon, text: "text-success", label: "border-success/30 bg-success/10" },
  warning: { icon: TriangleAlertIcon, text: "text-warning", label: "border-warning/35 bg-warning/10" },
  pending: { icon: ClockIcon, text: "text-warning", label: "border-warning/35 bg-warning/10" },
  error: { icon: CircleAlertIcon, text: "text-destructive", label: "border-destructive/30 bg-destructive/10" },
  info: { icon: InfoIcon, text: "text-informational", label: "border-informational/30 bg-informational/10" },
  neutral: { icon: MinusCircleIcon, text: "text-muted-foreground", label: "border-border bg-muted" },
} as const;

export type Status = keyof typeof STATUS;

/**
 * The single status indicator for the whole app (icon + text, never colour alone).
 * `inline` (default) suits table cells and key-value lists; `label` is a tinted
 * chip for headers and emphasis.
 */
export function StatusBadge({
  status,
  variant = "inline",
  children,
}: {
  status: Status;
  variant?: "inline" | "label";
  children: React.ReactNode;
}) {
  const s = STATUS[status];
  const Icon = s.icon;
  return (
    <span
      data-status={status}
      className={cn(
        "inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap",
        s.text,
        variant === "label" && cn("rounded-md border px-1.5 py-0.5", s.label),
      )}
    >
      <Icon aria-hidden className="size-3.5 shrink-0" />
      <span className={cn(status === "neutral" ? "text-foreground" : "text-foreground/90")}>{children}</span>
    </span>
  );
}
