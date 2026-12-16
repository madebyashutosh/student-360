"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import { minutesToTime, type SlotPatternValue } from "@/modules/academic-operations/engine";
import { PATTERN_LABELS, SLOT_PATTERNS, WEEKDAY_LABELS, type DateImpact, type SectionWeeklyView, type SlotView, type WeeklyModeValue } from "@/modules/academic-operations/shared";
import { apiMessage } from "./ops-ui";
import { ImpactDialog, isImpact } from "./section-dates-panel";

const NO_PATTERN = "__none__";
export const cellKey = (weekday: number, slot: number) => `${weekday}|${slot}`;

/** Weekday × lecture-slot grid of patterns. Shared by the manual editor and the import preview's corrections. */
export function WeeklyGrid({ slots, workingDays, value, onChange, disabled }: { slots: SlotView[]; workingDays: number[]; value: Record<string, SlotPatternValue>; onChange: (next: Record<string, SlotPatternValue>) => void; disabled?: boolean }) {
  const lecture = slots.filter((s) => s.kind === "LECTURE");
  if (lecture.length === 0 || workingDays.length === 0) return <p className="text-sm text-muted-foreground">The calendar has no lecture slots or working days yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[34rem] text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th className="w-32 pb-2 font-medium">Slot</th>
            {workingDays.map((d) => <th key={d} className="pb-2 pr-2 font-medium">{WEEKDAY_LABELS[d]}</th>)}
          </tr>
        </thead>
        <tbody>
          {lecture.map((s) => (
            <tr key={s.id}>
              <td className="whitespace-nowrap py-1 pr-2 text-xs">#{s.number} <span className="font-mono">{minutesToTime(s.startMinutes)}–{minutesToTime(s.endMinutes)}</span></td>
              {workingDays.map((d) => (
                <td key={d} className="py-1 pr-2">
                  <Select
                    disabled={disabled}
                    value={value[cellKey(d, s.number)] ?? NO_PATTERN}
                    onValueChange={(v) => {
                      const next = { ...value };
                      const pattern = SLOT_PATTERNS.find((p) => p === v);
                      if (pattern) next[cellKey(d, s.number)] = pattern;
                      else delete next[cellKey(d, s.number)];
                      onChange(next);
                    }}
                  >
                    <SelectTrigger className="h-8 w-full min-w-24" aria-label={`${WEEKDAY_LABELS[d]} slot ${s.number}`}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NO_PATTERN}>Empty</SelectItem>
                      {SLOT_PATTERNS.map((p) => <SelectItem key={p} value={p}>{PATTERN_LABELS[p]}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const gridToCells = (grid: Record<string, SlotPatternValue>) =>
  Object.entries(grid).map(([key, pattern]) => {
    const [weekday, slotNumber] = key.split("|").map(Number);
    return { weekday, slotNumber, pattern };
  });

export const cellsToGrid = (cells: { weekday: number; slotNumber: number; pattern: SlotPatternValue }[]) => Object.fromEntries(cells.map((c) => [cellKey(c.weekday, c.slotNumber), c.pattern]));

/** One section's weekly calendar: follow the department calendar, or choose its own slots and patterns from the shared grid. */
export function SectionWeeklyEditor({ calendarId, sectionId, sectionLabel, slots, workingDays, locked, open, onClose, onSaved }: {
  calendarId: string;
  sectionId: string;
  sectionLabel: string;
  slots: SlotView[];
  workingDays: number[];
  locked: boolean;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [view, setView] = useState<SectionWeeklyView | null>(null);
  const [mode, setMode] = useState<WeeklyModeValue>("INHERIT");
  const [grid, setGrid] = useState<Record<string, SlotPatternValue>>({});
  const [impact, setImpact] = useState<DateImpact | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const base = `/api/v1/academic-operations/calendars/${calendarId}/sections/${sectionId}/weekly`;

  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void (async () => {
      try {
        const next = await apiRequest<SectionWeeklyView>(base, "GET");
        if (cancelled) return;
        setView(next);
        setMode(next.mode);
        setGrid(cellsToGrid(next.mode === "CUSTOM" ? next.cells : next.defaultCells));
        setProblems([]);
      } catch (err) {
        if (cancelled) return;
        toast.error(apiMessage(err, "The weekly calendar could not be loaded"));
        closeRef.current();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, base]);

  async function save(acknowledgeImpact = false) {
    setBusy(true);
    setProblems([]);
    try {
      const saved = await apiRequest<SectionWeeklyView>(base, "PUT", { mode, cells: mode === "CUSTOM" ? gridToCells(grid) : [], acknowledgeImpact });
      setImpact(null);
      setView(saved);
      toast.success(mode === "CUSTOM" ? "Section weekly calendar saved" : "The section now follows the department calendar");
      onSaved();
      onClose();
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409 && isImpact(err.details)) setImpact(err.details.impact);
      else {
        const issues = err instanceof ApiClientError && typeof err.details === "object" && err.details !== null && "issues" in err.details && Array.isArray(err.details.issues) ? err.details.issues.filter((i): i is string => typeof i === "string") : [];
        setProblems(issues);
        toast.error(apiMessage(err, "The weekly calendar could not be saved"));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={(v) => !v && !busy && onClose()}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Weekly calendar · {sectionLabel}</DialogTitle>
            <DialogDescription>A section can follow the department’s weekly pattern or choose its own slots and patterns. Slot times always come from the calendar’s slot grid.</DialogDescription>
          </DialogHeader>
          {!view ? (
            <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading…</p>
          ) : (
            <div className="space-y-3">
              <div className="max-w-xs space-y-1.5">
                <Label htmlFor="sw-mode">Weekly calendar</Label>
                <Select value={mode} onValueChange={(v) => setMode(v === "CUSTOM" ? "CUSTOM" : "INHERIT")} disabled={busy || locked}>
                  <SelectTrigger id="sw-mode" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="INHERIT">Follow the department calendar</SelectItem>
                    <SelectItem value="CUSTOM">Custom for this section</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <WeeklyGrid slots={slots} workingDays={workingDays} value={grid} onChange={setGrid} disabled={busy || locked || mode === "INHERIT"} />
              {mode === "INHERIT" && <p className="text-xs text-muted-foreground">Showing the department pattern the section follows. Choose “Custom” to change it for this section only.</p>}
              {mode === "CUSTOM" && (
                <Button type="button" size="sm" variant="outline" disabled={busy || locked} onClick={() => setGrid(cellsToGrid(view.defaultCells))}>Start from the department pattern</Button>
              )}
              <p className="text-xs text-muted-foreground">
                Lecture opportunities within the semester dates: {view.capacity.total} ({view.capacity.theory} theory-only, {view.capacity.practical} practical-only, {view.capacity.any} any) for {view.required.theory + view.required.practical} planned lectures ({view.required.theory} theory, {view.required.practical} practical). Shown for the saved pattern.
              </p>
              {locked && <p className="text-xs text-warning">This calendar is locked. Only an administrator can change section calendars.</p>}
              {problems.length > 0 && (
                <ul className="list-disc space-y-0.5 pl-5 text-xs text-destructive">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button onClick={() => save()} disabled={busy || !view || locked}>{busy && <Loader2 className="animate-spin" />} Save weekly calendar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ImpactDialog pending={impact ? { impact } : null} busy={busy} onCancel={() => setImpact(null)} onConfirm={() => save(true)} />
    </>
  );
}
