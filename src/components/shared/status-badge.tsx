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
  success: { icon: CircleCheckIcon, style: "bg-success/15 text-success" }, // OK, Verified, Active
  pending: { icon: ClockIcon, style: "bg-warning/15 text-warning" }, // Pending, In progress
  warning: { icon: TriangleAlertIcon, style: "bg-warning/15 text-warning" }, // Warning, At risk
  error: { icon: CircleAlertIcon, style: "bg-destructive/15 text-destructive" }, // Severe, Rejected
  info: { icon: InfoIcon, style: "bg-informational/15 text-informational" }, // Info, In review
  neutral: { icon: MinusCircleIcon, style: "bg-muted-foreground/15 text-muted-foreground" }, // Suspended, Inactive
} as const;

export type Status = keyof typeof STATUS;

/**
 * The single status indicator for the whole app: compact icon + short text on a
 * tinted background. Identical in tables, profiles, dashboards and detail panels.
 */
export function StatusBadge({ status, children }: { status: Status; children: React.ReactNode }) {
  const { icon: Icon, style } = STATUS[status];
  return (
    <span
      data-status={status}
      className={cn(
        "inline-flex h-5 items-center gap-1 rounded-md px-1.5 text-xs leading-none font-semibold whitespace-nowrap",
        style,
      )}
    >
      <Icon aria-hidden className="size-3.5 shrink-0" />
      {children}
    </span>
  );
}
