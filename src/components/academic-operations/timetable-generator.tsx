"use client";

import { CalendarClock, Loader2, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DatePicker } from "@/components/shared/date-picker";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiRequest } from "@/lib/api/client";
import { formatDateTime } from "@/lib/utils";
import type { SubjectDistribution } from "@/modules/academic-operations/engine";
import { timeRange, type GenerationPreview } from "@/modules/academic-operations/shared";
import { Section, StatGrid, TypeTag, apiMessage, dateToIso, formatDay, formatShort, isoToDate } from "./ops-ui";

const PREVIEW_ROWS = 150;

function WeekBars({ perWeek }: { perWeek: SubjectDistribution["perWeek"] }) {
  const entries = Object.entries(perWeek).sort(([a], [b]) => a.localeCompare(b));
  const max = Math.max(1, ...entries.map(([, n]) => n));
  return (
    <div className="flex h-6 items-end gap-px" role="img" aria-label={`Sessions per week across ${entries.length} week(s)`}>
      {entries.map(([week, n]) => (
        <div key={week} className="w-1.5 rounded-sm bg-informational/60" style={{ height: `${(n / max) * 100}%` }} title={`Week of ${formatShort(week)}: ${n}`} />
      ))}
    </div>
  );
}

export function TimetableGenerator({ calendarId, calendarLabel, initial }: { calendarId: string; calendarLabel: string; initial: GenerationPreview | null }) {
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  const [fromDate, setFromDate] = useState("");
  const [busy, setBusy] = useState<"generate" | "publish" | "discard" | null>(null);
  const [confirm, setConfirm] = useState<"publish" | "discard" | null>(null);

  async function generate() {
    setBusy("generate");
    try {
      const next = await apiRequest<GenerationPreview>("/api/v1/academic-operations/generation", "POST", { calendarId, ...(fromDate ? { fromDate } : {}) });
      setDraft(next);
      toast.success(`Draft v${next.version} generated. Review it before publishing.`);
    } catch (err) {
      toast.error(apiMessage(err, "The timetable could not be generated"));
    } finally {
      setBusy(null);
    }
  }

  async function publish() {
    if (!draft) return;
    setBusy("publish");
    try {
      const result = await apiRequest<{ published: number }>(`/api/v1/academic-operations/generation/${draft.id}/publish`, "POST");
      toast.success(`Published ${result.published} lecture(s)`);
      setDraft(null);
      setConfirm(null);
      router.refresh();
    } catch (err) {
      toast.error(apiMessage(err, "The draft could not be published"));
    } finally {
      setBusy(null);
    }
  }

  async function discard() {
    if (!draft) return;
    setBusy("discard");
    try {
      await apiRequest(`/api/v1/academic-operations/generation/${draft.id}`, "DELETE");
      toast.success("Draft discarded");
      setDraft(null);
      setConfirm(null);
    } catch (err) {
      toast.error(apiMessage(err, "The draft could not be discarded"));
    } finally {
      setBusy(null);
    }
  }

  const report = draft?.report;
  const subjectLabel = (planId: string) => report?.perSubject.find((s) => s.planId === planId)?.subjectLabel ?? "Subject";

  return (
    <Section
      title={`Auto-fill timetable · ${calendarLabel}`}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <DatePicker className="w-44" placeholder="From date (optional)" value={fromDate ? isoToDate(fromDate) : undefined} onChange={(d) => setFromDate(d ? dateToIso(d) : "")} />
          <Button size="sm" onClick={generate} disabled={busy !== null}>
            {busy === "generate" ? <Loader2 className="animate-spin" /> : draft ? <RefreshCw /> : <CalendarClock />}
            {draft ? "Regenerate draft" : "Generate draft"}
          </Button>
        </div>
      }
    >
      {!draft || !report ? (
        <div className="p-4">
          <EmptyState icon={CalendarClock} title="No draft timetable" description="Generating a draft places every unscheduled planned session into free slots. Nothing is published until you review and publish it." />
        </div>
      ) : (
        <div className="space-y-4 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">Draft v{draft.version} · generated {formatDateTime(draft.createdAt)} · <StatusBadge status="pending">Not published</StatusBadge></p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setConfirm("discard")} disabled={busy !== null}>Discard</Button>
              <Button size="sm" onClick={() => setConfirm("publish")} disabled={busy !== null || draft.entries.length === 0}>Publish</Button>
            </div>
          </div>
          <StatGrid
            stats={[
              { label: "Required", value: String(report.totals.required), hint: `${report.totals.requiredTheory} T · ${report.totals.requiredPractical} P` },
              { label: "Placed", value: String(report.totals.scheduled), hint: `${report.totals.scheduledTheory} T · ${report.totals.scheduledPractical} P` },
              { label: "Unscheduled", value: String(report.totals.unscheduled) },
              { label: "Slots available", value: String(report.capacity.availableInstances), hint: `${report.capacity.theoryOnly} T · ${report.capacity.practicalOnly} P · ${report.capacity.any} any` },
              { label: "Holiday dates", value: String(report.capacity.excludedHolidayDates), hint: "Excluded from the semester" },
              { label: "Slots skipped", value: String(report.skipped.faculty + report.skipped.division + report.skipped.room), hint: `${report.skipped.faculty} faculty · ${report.skipped.division} division · ${report.skipped.room} room` },
            ]}
          />
          {report.totals.unscheduled > 0 && (
            <Alert variant="warning">
              <AlertTitle>{report.totals.unscheduled} session(s) could not be placed</AlertTitle>
              <AlertDescription>Add slots or working days to the calendar, relax the weekly pattern, or publish anyway and resolve these manually.</AlertDescription>
            </Alert>
          )}
          {report.warnings.length > 0 && (
            <Alert variant="info">
              <AlertTitle>Notes</AlertTitle>
              <AlertDescription><ul className="list-disc pl-4">{report.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></AlertDescription>
            </Alert>
          )}
          {report.conflicts.length > 0 && (
            <div className="rounded-lg border">
              <h3 className="border-b px-3 py-2 text-sm font-semibold">Conflicts ({report.conflicts.length})</h3>
              <div className="max-h-64 overflow-auto">
                <Table>
                  <TableHeader><TableRow><TableHead>Kind</TableHead><TableHead>When</TableHead><TableHead>Detail</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {report.conflicts.map((c, i) => (
                      <TableRow key={i}>
                        <TableCell><StatusBadge status="error">{c.kind.toLowerCase()}</StatusBadge></TableCell>
                        <TableCell className="whitespace-nowrap text-xs">{formatDay(c.date)}</TableCell>
                        <TableCell className="text-xs">{c.message}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}
          {report.unscheduled.length > 0 && (
            <div className="rounded-lg border">
              <h3 className="border-b px-3 py-2 text-sm font-semibold">Unscheduled sessions ({report.unscheduled.length})</h3>
              <div className="max-h-64 overflow-auto">
                <Table>
                  <TableHeader><TableRow><TableHead>Subject</TableHead><TableHead>#</TableHead><TableHead>Type</TableHead><TableHead>Reason</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {report.unscheduled.map((u) => (
                      <TableRow key={u.plannedSessionId}>
                        <TableCell className="max-w-56 truncate">{subjectLabel(u.planId)}</TableCell>
                        <TableCell className="tabular-nums">{u.sequence}</TableCell>
                        <TableCell><TypeTag type={u.type} /></TableCell>
                        <TableCell className="text-xs">{u.message}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}
          <div className="rounded-lg border">
            <h3 className="border-b px-3 py-2 text-sm font-semibold">Distribution by subject</h3>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Subject</TableHead>
                    <TableHead className="text-right">Placed</TableHead>
                    <TableHead className="text-right">T / P</TableHead>
                    <TableHead>Range</TableHead>
                    <TableHead>Per week</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {report.perSubject.map((s) => (
                    <TableRow key={s.planId}>
                      <TableCell className="max-w-56 truncate">{s.subjectLabel}</TableCell>
                      <TableCell className="text-right tabular-nums">{s.scheduled}/{s.required}{s.unscheduled > 0 && <span className="text-destructive"> ({s.unscheduled} left)</span>}</TableCell>
                      <TableCell className="text-right tabular-nums">{s.theoryScheduled} / {s.practicalScheduled}</TableCell>
                      <TableCell className="whitespace-nowrap text-xs">{s.firstDate && s.lastDate ? `${formatShort(s.firstDate)} – ${formatShort(s.lastDate)}` : "—"}</TableCell>
                      <TableCell><WeekBars perWeek={s.perWeek} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
          <div className="rounded-lg border">
            <h3 className="border-b px-3 py-2 text-sm font-semibold">Placements{draft.entries.length > PREVIEW_ROWS ? ` (first ${PREVIEW_ROWS} of ${draft.entries.length})` : ` (${draft.entries.length})`}</h3>
            <div className="max-h-96 overflow-auto">
              <Table>
                <TableHeader>
                  <TableRow><TableHead>Date</TableHead><TableHead>Time</TableHead><TableHead>Subject</TableHead><TableHead>Division</TableHead><TableHead>#</TableHead><TableHead>Type</TableHead><TableHead>Topic</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {draft.entries.slice(0, PREVIEW_ROWS).map((e) => (
                    <TableRow key={e.plannedSessionId}>
                      <TableCell className="whitespace-nowrap text-xs">{formatDay(e.date)}</TableCell>
                      <TableCell className="font-mono text-xs">{timeRange(e.startMinutes, e.endMinutes)}</TableCell>
                      <TableCell className="max-w-48 truncate"><span className="font-mono text-xs">{e.subjectCode}</span> {e.subjectName}</TableCell>
                      <TableCell>{e.divisionName}</TableCell>
                      <TableCell className="tabular-nums">{e.sequence}</TableCell>
                      <TableCell><TypeTag type={e.type} /></TableCell>
                      <TableCell className="max-w-64 truncate">{e.topic}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={confirm === "publish"}
        onOpenChange={(v) => !v && setConfirm(null)}
        title="Publish this timetable?"
        description={`${draft?.entries.length ?? 0} lecture(s) become visible to faculty and students.${draft && draft.report.totals.unscheduled > 0 ? ` ${draft.report.totals.unscheduled} session(s) stay unscheduled.` : ""}`}
        confirmLabel="Publish timetable"
        pending={busy === "publish"}
        onConfirm={publish}
      />
      <ConfirmDialog open={confirm === "discard"} onOpenChange={(v) => !v && setConfirm(null)} title="Discard this draft?" description="The draft is deleted. Published lectures are not affected." confirmLabel="Discard draft" destructive pending={busy === "discard"} onConfirm={discard} />
    </Section>
  );
}
