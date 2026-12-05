import { Badge } from "@/components/ui/badge";

const STATUS_VARIANT = {
  success: "success",
  warning: "warning",
  info: "info",
  error: "destructive",
  neutral: "secondary",
} as const;

export type Status = keyof typeof STATUS_VARIANT;

/** Consistent semantic status indicator; use instead of ad-hoc coloured badges. */
export function StatusBadge({ status, children }: { status: Status; children: React.ReactNode }) {
  return (
    <Badge variant={STATUS_VARIANT[status]}>
      <span aria-hidden className="size-1.5 rounded-full bg-current opacity-80" />
      {children}
    </Badge>
  );
}
