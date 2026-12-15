"use client";

import { Loader2, Pencil, RotateCcw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { DatePicker } from "@/components/shared/date-picker";
import { FormMessage } from "@/components/shared/form-message";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import type { DateImpact, SectionDatesResult, SectionDatesView } from "@/modules/academic-operations/shared";
import { Section, apiMessage, dateToIso, formatDay, isoToDate } from "./ops-ui";

interface Edit { ids: string[]; title: string; start: string | null; end: string | null }
interface Pending { edit: Edit; impact: DateImpact }

export const isImpact = (details: unknown): details is { impact: DateImpact } => typeof details === "object" && details !== null && "impact" in details;

/** Section-wise semester dates of a calendar: inherited by default, optionally overridden per section. */
export function SectionDatesPanel({ initial }: { initial: SectionDatesView }) {
  const [view, setView] = useState(initial);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [edit, setEdit] = useState<Edit | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState("");

  const ids = view.sections.map((s) => s.sectionId);
  const allSelected = ids.length > 0 && ids.every((id) => selected.has(id));
  const toggle = (id: string) => setSelected((prev) => { const next = new Set(prev); if (!next.delete(id)) next.add(id); return next; });

  async function submit(target: Edit, acknowledgeImpact: boolean, success: string) {
    setBusy(true);
    setErrors({});
    try {
      const result = await apiRequest<SectionDatesResult>(`/api/v1/academic-operations/calendars/${view.calendarId}/sections`, "PUT", {
        sectionIds: target.ids,
        startDate: target.start,
        endDate: target.end,
        acknowledgeImpact,
      });
      setView(result.view);
      setSelected(new Set());
      setEdit(null);
      setPending(null);
      toast.success(result.impact.scheduled > 0 ? `${success}. ${result.impact.scheduled} scheduled lecture(s) outside the new dates were left unchanged.` : success);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409 && isImpact(err.details)) {
        setPending({ edit: target, impact: err.details.impact });
      } else {
        if (err instanceof ApiClientError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
        toast.error(apiMessage(err, "The section dates could not be saved"));
      }
    } finally {
      setBusy(false);
    }
  }

  const editRows = (rowIds: string[]) => {
    const rows = view.sections.filter((s) => rowIds.includes(s.sectionId));
    const same = rows.every((r) => r.startOverride === rows[0].startOverride && r.endOverride === rows[0].endOverride);
    setErrors({});
    setEdit({ ids: rowIds, title: rows.length === 1 ? `Edit dates · ${rows[0].programLabel} ${rows[0].sectionName}` : `Edit dates for ${rows.length} sections`, start: same ? rows[0].startOverride : null, end: same ? rows[0].endOverride : null });
  };
  const reset = (rowIds: string[]) => submit({ ids: rowIds, title: "", start: null, end: null }, false, "Dates reset to the calendar default");
  const chosen = [...selected];

  return (
    <Section
      title="Sections and semester dates"
      actions={
        chosen.length > 0 ? (
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">{chosen.length} selected</span>
            <Button size="sm" variant="outline" onClick={() => editRows(chosen)}><Pencil /> Edit dates</Button>
            <Button size="sm" variant="outline" onClick={() => reset(chosen)} disabled={busy}><RotateCcw /> Reset to default</Button>
          </div>
        ) : null
      }
    >
      <p className="border-b px-4 py-2 text-sm text-muted-foreground">
        Sections follow the calendar’s {formatDay(view.defaultStartDate)} – {formatDay(view.defaultEndDate)} unless a start or end date is overridden. Slots, working days, weekly pattern and holidays are shared by every section.
      </p>
      {view.sections.length === 0 ? (
        <p className="p-4 text-sm text-muted-foreground">No sections are on this calendar yet. Add the sections that follow it.</p>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10"><Checkbox aria-label="Select all sections" checked={allSelected} onCheckedChange={(on) => setSelected(on === true ? new Set(ids) : new Set())} /></TableHead>
                <TableHead>Section</TableHead>
                <TableHead>Start date</TableHead>
                <TableHead>End date</TableHead>
                <TableHead>Configuration</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {view.sections.map((s) => (
                <TableRow key={s.sectionId} data-state={selected.has(s.sectionId) ? "selected" : undefined}>
                  <TableCell><Checkbox aria-label={`Select ${s.programLabel} ${s.sectionName}`} checked={selected.has(s.sectionId)} onCheckedChange={() => toggle(s.sectionId)} /></TableCell>
                  <TableCell className="whitespace-nowrap">{s.programLabel} · {s.sectionName}</TableCell>
                  <TableCell className="whitespace-nowrap tabular-nums">{formatDay(s.startDate)}{s.startOverride ? "" : <span className="text-muted-foreground"> (default)</span>}</TableCell>
                  <TableCell className="whitespace-nowrap tabular-nums">{formatDay(s.endDate)}{s.endOverride ? "" : <span className="text-muted-foreground"> (default)</span>}</TableCell>
                  <TableCell><StatusBadge status={s.custom ? "info" : "neutral"}>{s.custom ? "Custom" : "Default"}</StatusBadge></TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="ghost" onClick={() => editRows([s.sectionId])}><Pencil /> Edit dates</Button>
                      <Button size="sm" variant="ghost" disabled={!s.custom || busy} onClick={() => reset([s.sectionId])}><RotateCcw /> Reset to default</Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {view.available.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t px-4 py-3">
          <Label htmlFor="sd-add" className="text-sm">Add section</Label>
          <Select value={adding} onValueChange={(id) => { setAdding(""); void submit({ ids: [id], title: "", start: null, end: null }, false, "Section added with the default dates"); }} disabled={busy}>
            <SelectTrigger id="sd-add" className="w-64"><SelectValue placeholder="Select a section" /></SelectTrigger>
            <SelectContent>{view.available.map((s) => <SelectItem key={s.sectionId} value={s.sectionId}>{s.label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      )}

      <Dialog open={!!edit} onOpenChange={(open) => !open && setEdit(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{edit?.title}</DialogTitle>
            <DialogDescription>Leave a date empty to follow the calendar default ({formatDay(view.defaultStartDate)} – {formatDay(view.defaultEndDate)}).</DialogDescription>
          </DialogHeader>
          {edit && (
            <div className="grid gap-3 sm:grid-cols-2">
              {(["start", "end"] as const).map((side) => (
                <div key={side} className="space-y-1.5">
                  <Label htmlFor={`sd-${side}`}>{side === "start" ? "Start date" : "End date"}</Label>
                  <DatePicker
                    id={`sd-${side}`}
                    className="w-full"
                    placeholder={`Default · ${formatDay(side === "start" ? view.defaultStartDate : view.defaultEndDate)}`}
                    value={edit[side] ? isoToDate(edit[side]) : undefined}
                    invalid={!!errors[side === "start" ? "startDate" : "endDate"]}
                    onChange={(d) => setEdit({ ...edit, [side]: d ? dateToIso(d) : null })}
                  />
                  {edit[side] && <Button type="button" size="sm" variant="ghost" onClick={() => setEdit({ ...edit, [side]: null })}>Use default</Button>}
                  <FormMessage>{errors[side === "start" ? "startDate" : "endDate"]}</FormMessage>
                </div>
              ))}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEdit(null)} disabled={busy}>Cancel</Button>
            <Button onClick={() => edit && submit(edit, false, "Section dates saved")} disabled={busy}>{busy && <Loader2 className="animate-spin" />} Save dates</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ImpactDialog pending={pending} busy={busy} onCancel={() => setPending(null)} onConfirm={() => pending && submit(pending.edit, true, "Section dates saved")} />
    </Section>
  );
}

export function ImpactDialog({ pending, busy, onCancel, onConfirm }: { pending: { impact: DateImpact } | null; busy: boolean; onCancel: () => void; onConfirm: () => void }) {
  return (
    <Dialog open={!!pending} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Scheduled lectures fall outside the new dates</DialogTitle>
          <DialogDescription>
            {pending?.impact.scheduled} scheduled lecture(s) would sit outside the section’s semester dates. They are not cancelled or moved; reschedule them from the Schedule page afterwards.
          </DialogDescription>
        </DialogHeader>
        <ul className="max-h-60 space-y-1 overflow-y-auto text-sm">
          {pending?.impact.sections.filter((s) => s.scheduled > 0).map((s) => (
            <li key={s.sectionId} className="flex justify-between gap-3 rounded-md border px-3 py-1.5">
              <span>Section {s.sectionName}</span>
              <span className="tabular-nums text-muted-foreground">{s.scheduled} lecture(s) · {formatDay(s.earliest)} – {formatDay(s.latest)}</span>
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={busy}>Cancel</Button>
          <Button onClick={onConfirm} disabled={busy}>{busy && <Loader2 className="animate-spin" />} Save and keep these lectures</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
