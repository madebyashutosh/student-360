import { StatusBadge } from "@/components/shared/status-badge";
import { ELIGIBILITY_LABELS, type EligibilityStatus } from "@/modules/attendance/shared";

const BADGE: Record<EligibilityStatus, "success" | "error" | "neutral"> = {
  ELIGIBLE: "success",
  BELOW_THRESHOLD: "error",
  NOT_EVALUATED: "neutral",
};

export function EligibilityBadge({ status }: { status: EligibilityStatus }) {
  return <StatusBadge status={BADGE[status]}>{ELIGIBILITY_LABELS[status]}</StatusBadge>;
}

export const REASON_TEXT = {
  NO_SESSIONS: "No sessions have been conducted yet",
  NO_THRESHOLD: "No threshold applies",
} as const;

export const formatPercent = (value: number | null) => (value === null ? "—" : `${value.toFixed(2)}%`);

/** A date-only value ("YYYY-MM-DD") shown as the same calendar day in every timezone. */
export function formatDay(iso: string) {
  return new Date(`${iso}T00:00:00.000Z`).toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}
