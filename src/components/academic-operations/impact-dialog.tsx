"use client";

import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatTime, type DateImpact } from "@/modules/academic-operations/shared";
import { formatDay } from "./ops-ui";

export const isImpact = (details: unknown): details is { impact: DateImpact } => typeof details === "object" && details !== null && "impact" in details;

const KIND_TEXT = { CALENDAR: "outside the dates or working days", HOLIDAY: "on a day off", PATTERN: "in a slot or weekly pattern that no longer applies" } as const;

/**
 * What a calendar change would do to lectures that are already scheduled. Nothing is cancelled or moved: confirming only
 * saves the calendar and leaves those lectures where they are for a coordinator to reschedule.
 */
export function ImpactDialog({ pending, busy, onCancel, onConfirm }: { pending: { impact: DateImpact } | null; busy: boolean; onCancel: () => void; onConfirm: () => void }) {
  const impact = pending?.impact;
  const reasons = impact?.byKind ? (Object.entries(impact.byKind) as [keyof typeof KIND_TEXT, number][]).filter(([, n]) => n > 0).map(([kind, n]) => `${n} ${KIND_TEXT[kind]}`) : [];
  return (
    <Dialog open={!!pending} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Scheduled lectures would be affected</DialogTitle>
          <DialogDescription>
            {impact?.scheduled} scheduled lecture(s) would no longer fit the calendar{reasons.length ? ` (${reasons.join("; ")})` : " (they fall outside the new semester dates)"}. They are not cancelled or moved; reschedule them from the Timetable afterwards.
            {impact && impact.completed > 0 ? ` ${impact.completed} completed lecture(s) are also affected; they are kept as they are.` : ""}
          </DialogDescription>
        </DialogHeader>
        <ul className="max-h-48 space-y-1 overflow-y-auto text-sm">
          {impact?.sections.filter((s) => s.scheduled > 0).map((s) => (
            <li key={s.sectionId} className="flex justify-between gap-3 rounded-md border px-3 py-1.5">
              <span>Section {s.sectionName}</span>
              <span className="tabular-nums text-muted-foreground">{s.scheduled} lecture(s) · {formatDay(s.earliest)} – {formatDay(s.latest)}</span>
            </li>
          ))}
        </ul>
        {impact?.lectures && impact.lectures.some((l) => l.status === "SCHEDULED") && (
          <ul className="max-h-40 space-y-0.5 overflow-y-auto text-xs text-muted-foreground">
            {impact.lectures.filter((l) => l.status === "SCHEDULED").slice(0, 12).map((l) => (
              <li key={l.lectureId}>{formatDay(l.date)} {formatTime(l.startMinutes)} · {l.subjectCode} · Section {l.sectionName}: {l.reason}</li>
            ))}
          </ul>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={busy}>Cancel</Button>
          <Button onClick={onConfirm} disabled={busy}>{busy && <Loader2 className="animate-spin" />} Save and keep these lectures</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
