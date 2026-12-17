"use client";

import { Loader2, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DatePicker } from "@/components/shared/date-picker";
import { FormMessage } from "@/components/shared/form-message";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import { minutesToTime, type SlotPatternValue } from "@/modules/academic-operations/engine";
import {
  HOLIDAY_KINDS,
  CALENDAR_STATUSES,
  CALENDAR_STATUS_LABELS,
  HOLIDAY_KIND_LABELS,
  PATTERN_LABELS,
  SLOT_KINDS,
  SLOT_KIND_LABELS,
  SLOT_PATTERNS,
  WEEKDAY_LABELS,
  type CalendarStatusValue,
  type CalendarView,
  type DateImpact,
  type FilterOptions,
  type HolidayKindValue,
  type SectionDatesView,
  type SlotKindValue,
} from "@/modules/academic-operations/shared";
import { CALENDAR_CREATION_NOTE } from "@/components/shared/academic-periods-guide";
import { Section, apiMessage, dateToIso, isoToDate } from "./ops-ui";
import { ImpactDialog, SectionDatesPanel, isImpact } from "./section-dates-panel";

interface SlotDraft { number: number; label: string; kind: SlotKindValue; start: string; end: string }
interface HolidayDraft { name: string; kind: HolidayKindValue; startDate: string; endDate: string; followsWeekday: number | null }
const NO_PATTERN = "__none__";
const cellKey = (weekday: number, slot: number) => `${weekday}|${slot}`;

export function CalendarEditor({
  initial,
  departments,
  sections,
  sectionDates,
}: {
  initial: CalendarView | null;
  departments: { id: string; name: string }[];
  sections: FilterOptions["sections"];
  sectionDates: SectionDatesView | null;
}) {
  const router = useRouter();
  const [departmentId, setDepartmentId] = useState(initial?.departmentId ?? "");
  const [academicYear, setAcademicYear] = useState(initial?.academicYear ?? "");
  const [semester, setSemester] = useState(initial ? String(initial.semester) : "");
  const [startDate, setStartDate] = useState(initial?.startDate ?? "");
  const [endDate, setEndDate] = useState(initial?.endDate ?? "");
  const [workingDays, setWorkingDays] = useState<number[]>(initial?.workingDays ?? [1, 2, 3, 4, 5]);
  const [lectureMinutes, setLectureMinutes] = useState(String(initial?.lectureMinutes ?? 60));
  const [slots, setSlots] = useState<SlotDraft[]>(initial?.slots.map((s) => ({ number: s.number, label: s.label ?? "", kind: s.kind, start: minutesToTime(s.startMinutes), end: minutesToTime(s.endMinutes) })) ?? []);
  const [weekly, setWeekly] = useState<Record<string, SlotPatternValue>>(() => Object.fromEntries((initial?.weekly ?? []).map((w) => [cellKey(w.weekday, w.slotNumber), w.pattern])));
  const [holidays, setHolidays] = useState<HolidayDraft[]>(initial?.holidays.map((h) => ({ name: h.name, kind: h.kind, startDate: h.startDate, endDate: h.endDate, followsWeekday: h.followsWeekday })) ?? []);
  const [sectionIds, setSectionIds] = useState<string[]>([]);
  const [impact, setImpact] = useState<DateImpact | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<CalendarStatusValue>(initial?.status ?? "ACTIVE");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const departmentSections = sections.filter((s) => s.departmentId === departmentId);
  const lectureSlots = slots.filter((s) => s.kind === "LECTURE");
  const patch = <T,>(list: T[], i: number, change: Partial<T>) => list.map((item, idx) => (idx === i ? { ...item, ...change } : item));

  function addSlot() {
    const last = slots.at(-1);
    setSlots([...slots, { number: (last?.number ?? 0) + 1, label: "", kind: "LECTURE", start: last?.end ?? "", end: "" }]);
  }

  async function save(acknowledgeImpact = false) {
    setBusy(true);
    setErrors({});
    try {
      const saved = await apiRequest<CalendarView>("/api/v1/academic-operations/calendars", "POST", {
        departmentId,
        academicYear,
        semester: Number(semester),
        startDate,
        endDate,
        workingDays,
        lectureMinutes: Number(lectureMinutes),
        slots: slots.map((s) => ({ number: s.number, label: s.label || undefined, kind: s.kind, start: s.start, end: s.end })),
        weekly: Object.entries(weekly)
          .filter(([key]) => {
            const [day, slot] = key.split("|").map(Number);
            return workingDays.includes(day) && lectureSlots.some((s) => s.number === slot);
          })
          .map(([key, pattern]) => {
            const [weekday, slotNumber] = key.split("|").map(Number);
            return { weekday, slotNumber, pattern };
          }),
        holidays: holidays.map((h) => (h.kind === "SPECIAL_WORKING" ? { ...h, endDate: h.startDate } : { ...h, followsWeekday: null })),
        sectionIds: initial ? [] : sectionIds,
        acknowledgeImpact,
      });
      setImpact(null);
      toast.success("Semester calendar saved");
      router.push(`/academic-operations/calendar?id=${saved.id}`);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409 && isImpact(err.details)) {
        setImpact(err.details.impact);
      } else {
        if (err instanceof ApiClientError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
        toast.error(apiMessage(err, "The calendar could not be saved"));
      }
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus() {
    if (!initial) return;
    setBusy(true);
    try {
      await apiRequest<CalendarView>(`/api/v1/academic-operations/calendars/${initial.id}/status`, "PUT", { status });
      toast.success(`Calendar is now ${CALENDAR_STATUS_LABELS[status].toLowerCase()}`);
      router.refresh();
    } catch (err) {
      toast.error(apiMessage(err, "The status could not be changed"));
      setStatus(initial.status);
    } finally {
      setBusy(false);
    }
  }

  const slotError = errors.slots ?? errors.weekly ?? errors.holidays;

  return (
    <div className="space-y-4">
      <Section title="Semester">
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <p className="text-xs text-muted-foreground lg:col-span-4">{CALENDAR_CREATION_NOTE}</p>
          <div className="space-y-1.5">
            <Label htmlFor="cal-dept">Department</Label>
            <Select value={departmentId} onValueChange={setDepartmentId} disabled={!!initial}>
              <SelectTrigger id="cal-dept" className="w-full" aria-invalid={!!errors.departmentId}><SelectValue placeholder="Select department" /></SelectTrigger>
              <SelectContent>{departments.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent>
            </Select>
            <FormMessage>{errors.departmentId}</FormMessage>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cal-year">Academic year</Label>
            <Input id="cal-year" placeholder="2025-26" value={academicYear} disabled={!!initial} onChange={(e) => setAcademicYear(e.target.value)} aria-invalid={!!errors.academicYear} />
            <FormMessage>{errors.academicYear}</FormMessage>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cal-sem">Semester</Label>
            <Input id="cal-sem" type="number" min={1} max={20} value={semester} disabled={!!initial} onChange={(e) => setSemester(e.target.value)} aria-invalid={!!errors.semester} />
            <FormMessage>{errors.semester}</FormMessage>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cal-min">Lecture length (minutes)</Label>
            <Input id="cal-min" type="number" min={15} max={240} value={lectureMinutes} onChange={(e) => setLectureMinutes(e.target.value)} aria-invalid={!!errors.lectureMinutes} />
            <FormMessage>{errors.lectureMinutes}</FormMessage>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cal-start">Start date</Label>
            <DatePicker id="cal-start" className="w-full" value={startDate ? isoToDate(startDate) : undefined} onChange={(d) => setStartDate(d ? dateToIso(d) : "")} invalid={!!errors.startDate} />
            <FormMessage>{errors.startDate}</FormMessage>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cal-end">End date</Label>
            <DatePicker id="cal-end" className="w-full" value={endDate ? isoToDate(endDate) : undefined} onChange={(d) => setEndDate(d ? dateToIso(d) : "")} invalid={!!errors.endDate} />
            <FormMessage>{errors.endDate}</FormMessage>
          </div>
          <fieldset className="space-y-1.5 sm:col-span-2">
            <legend className="text-sm font-medium">Working days</legend>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAY_LABELS.map((label, day) => {
                const on = workingDays.includes(day);
                return (
                  <Button key={label} type="button" size="sm" variant={on ? "default" : "outline"} aria-pressed={on} onClick={() => setWorkingDays(on ? workingDays.filter((d) => d !== day) : [...workingDays, day].sort())}>
                    {label.slice(0, 3)}
                  </Button>
                );
              })}
            </div>
            <FormMessage>{errors.workingDays}</FormMessage>
          </fieldset>
        </div>
      </Section>

      {initial && (
        <Section title="Status">
          <div className="flex flex-wrap items-end gap-3 p-4">
            <div className="space-y-1.5">
              <Label htmlFor="cal-status">Calendar status</Label>
              <Select value={status} onValueChange={(v) => setStatus(CALENDAR_STATUSES.find((k) => k === v) ?? "ACTIVE")}>
                <SelectTrigger id="cal-status" className="w-44"><SelectValue /></SelectTrigger>
                <SelectContent>{CALENDAR_STATUSES.map((k) => <SelectItem key={k} value={k}>{CALENDAR_STATUS_LABELS[k]}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <Button variant="outline" onClick={changeStatus} disabled={busy || status === initial.status}>Apply status</Button>
            <p className="max-w-xl text-xs text-muted-foreground">Draft calendars cannot generate or publish a timetable. A locked calendar can still generate timetables, but only an administrator can change its dates, slots, pattern, holidays or section calendars.</p>
          </div>
        </Section>
      )}

      {sectionDates ? (
        <SectionDatesPanel initial={sectionDates} calendarStatus={initial?.status ?? "ACTIVE"} slots={initial?.slots ?? []} workingDays={initial?.workingDays ?? []} />
      ) : (
        <Section title="Sections">
          <div className="space-y-2 p-4">
            <p className="text-sm text-muted-foreground">Choose the sections that follow this calendar. They all inherit the start and end dates above; dates can be adjusted per section after saving.</p>
            {!departmentId ? <p className="text-sm text-muted-foreground">Select a department to list its sections.</p> : departmentSections.length === 0 ? <p className="text-sm text-muted-foreground">This department has no sections yet.</p> : (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {departmentSections.map((s) => (
                  <Label key={s.id} htmlFor={`cal-sec-${s.id}`} className="flex items-center gap-2 rounded-md border px-3 py-2 font-normal">
                    <Checkbox id={`cal-sec-${s.id}`} checked={sectionIds.includes(s.id)} onCheckedChange={(on) => setSectionIds(on === true ? [...sectionIds, s.id] : sectionIds.filter((id) => id !== s.id))} />
                    {s.label}
                  </Label>
                ))}
              </div>
            )}
            <FormMessage>{errors.sectionIds}</FormMessage>
          </div>
        </Section>
      )}

      <Section title="Time slots" actions={<Button size="sm" variant="outline" onClick={addSlot}><Plus /> Add slot</Button>}>
        <div className="space-y-2 p-4">
          {slots.length === 0 && <p className="text-sm text-muted-foreground">Add the day’s lecture slots, breaks and lunch. Times use the 24-hour format HH:mm. Section calendars choose from these slots; they cannot define slot times of their own.</p>}
          {initial?.warnings.map((w) => <p key={w} className="text-xs text-warning">{w}</p>)}
          {slots.map((s, i) => (
            <div key={i} className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[4rem_1fr_9rem_7rem_7rem_auto]">
              <div className="space-y-1"><Label className="text-xs" htmlFor={`slot-n-${i}`}>No.</Label><Input id={`slot-n-${i}`} type="number" min={1} max={20} value={s.number} onChange={(e) => setSlots(patch(slots, i, { number: Number(e.target.value) }))} /></div>
              <div className="space-y-1"><Label className="text-xs" htmlFor={`slot-l-${i}`}>Label</Label><Input id={`slot-l-${i}`} value={s.label} placeholder="Optional" onChange={(e) => setSlots(patch(slots, i, { label: e.target.value }))} /></div>
              <div className="space-y-1">
                <Label className="text-xs" htmlFor={`slot-k-${i}`}>Kind</Label>
                <Select value={s.kind} onValueChange={(v) => setSlots(patch(slots, i, { kind: SLOT_KINDS.find((k) => k === v) ?? "LECTURE" }))}>
                  <SelectTrigger id={`slot-k-${i}`} className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>{SLOT_KINDS.map((k) => <SelectItem key={k} value={k}>{SLOT_KIND_LABELS[k]}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1"><Label className="text-xs" htmlFor={`slot-s-${i}`}>Starts</Label><Input id={`slot-s-${i}`} placeholder="09:00" value={s.start} onChange={(e) => setSlots(patch(slots, i, { start: e.target.value }))} className="font-mono" /></div>
              <div className="space-y-1"><Label className="text-xs" htmlFor={`slot-e-${i}`}>Ends</Label><Input id={`slot-e-${i}`} placeholder="10:00" value={s.end} onChange={(e) => setSlots(patch(slots, i, { end: e.target.value }))} className="font-mono" /></div>
              <Button variant="ghost" size="icon" aria-label={`Remove slot ${s.number}`} onClick={() => setSlots(slots.filter((_, idx) => idx !== i))}><Trash2 /></Button>
            </div>
          ))}
          <FormMessage>{errors.slots}</FormMessage>
        </div>
      </Section>

      <Section title="Weekly pattern">
        <div className="space-y-2 p-4">
          <p className="text-sm text-muted-foreground">For each lecture slot and working day, choose whether it takes any lecture, only Theory, only Practical, or stays empty.</p>
          {lectureSlots.length === 0 || workingDays.length === 0 ? (
            <p className="text-sm text-muted-foreground">Add lecture slots and working days first.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[40rem] text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground">
                    <th className="w-28 pb-2 font-medium">Slot</th>
                    {workingDays.map((d) => <th key={d} className="pb-2 pr-2 font-medium">{WEEKDAY_LABELS[d]}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {lectureSlots.map((s) => (
                    <tr key={s.number}>
                      <td className="py-1 pr-2 whitespace-nowrap text-xs">#{s.number} <span className="font-mono">{s.start}–{s.end}</span></td>
                      {workingDays.map((d) => (
                        <td key={d} className="py-1 pr-2">
                          <Select
                            value={weekly[cellKey(d, s.number)] ?? NO_PATTERN}
                            onValueChange={(v) =>
                              setWeekly((w) => {
                                const next = { ...w };
                                const pattern = SLOT_PATTERNS.find((p) => p === v);
                                if (pattern) next[cellKey(d, s.number)] = pattern;
                                else delete next[cellKey(d, s.number)];
                                return next;
                              })
                            }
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
          )}
          {slotError && errors.weekly && <FormMessage>{errors.weekly}</FormMessage>}
        </div>
      </Section>

      <Section title="Holidays and vacations" actions={<Button size="sm" variant="outline" onClick={() => setHolidays([...holidays, { name: "", kind: "HOLIDAY", startDate: "", endDate: "", followsWeekday: null }])}><Plus /> Add holiday or special day</Button>}>
        <div className="space-y-2 p-4">
          {holidays.length === 0 && <p className="text-sm text-muted-foreground">No holidays added. Lectures are never scheduled on holidays, vacations or non-working days. A special working day is taught on a date that would normally be off, following the weekly pattern of the weekday you choose.</p>}
          {holidays.map((h, i) => (
            <div key={i} className="grid items-end gap-2 sm:grid-cols-[1fr_12rem_11rem_11rem_auto]">
              <div className="space-y-1"><Label className="text-xs" htmlFor={`hol-n-${i}`}>Name</Label><Input id={`hol-n-${i}`} value={h.name} onChange={(e) => setHolidays(patch(holidays, i, { name: e.target.value }))} /></div>
              <div className="space-y-1">
                <Label className="text-xs" htmlFor={`hol-k-${i}`}>Kind</Label>
                <Select value={h.kind} onValueChange={(v) => setHolidays(patch(holidays, i, { kind: HOLIDAY_KINDS.find((k) => k === v) ?? "HOLIDAY", followsWeekday: v === "SPECIAL_WORKING" ? (h.followsWeekday ?? workingDays[0] ?? 1) : null }))}>
                  <SelectTrigger id={`hol-k-${i}`} className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>{HOLIDAY_KINDS.map((k) => <SelectItem key={k} value={k}>{HOLIDAY_KIND_LABELS[k]}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1"><Label className="text-xs" htmlFor={`hol-s-${i}`}>From</Label><DatePicker id={`hol-s-${i}`} className="w-full" value={h.startDate ? isoToDate(h.startDate) : undefined} onChange={(d) => setHolidays(patch(holidays, i, { startDate: d ? dateToIso(d) : "", endDate: h.endDate || (d ? dateToIso(d) : "") }))} /></div>
              {h.kind === "SPECIAL_WORKING" ? (
                <div className="space-y-1">
                  <Label className="text-xs" htmlFor={`hol-f-${i}`}>Follows the pattern of</Label>
                  <Select value={String(h.followsWeekday ?? "")} onValueChange={(v) => setHolidays(patch(holidays, i, { followsWeekday: Number(v) }))}>
                    <SelectTrigger id={`hol-f-${i}`} className="w-full"><SelectValue placeholder="Weekday" /></SelectTrigger>
                    <SelectContent>{workingDays.map((d) => <SelectItem key={d} value={String(d)}>{WEEKDAY_LABELS[d]}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              ) : (
                <div className="space-y-1"><Label className="text-xs" htmlFor={`hol-e-${i}`}>To</Label><DatePicker id={`hol-e-${i}`} className="w-full" value={h.endDate ? isoToDate(h.endDate) : undefined} onChange={(d) => setHolidays(patch(holidays, i, { endDate: d ? dateToIso(d) : "" }))} /></div>
              )}
              <Button variant="ghost" size="icon" aria-label={`Remove holiday ${h.name || i + 1}`} onClick={() => setHolidays(holidays.filter((_, idx) => idx !== i))}><Trash2 /></Button>
            </div>
          ))}
          <FormMessage>{errors.holidays}</FormMessage>
        </div>
      </Section>

      <div className="flex gap-2">
        <Button onClick={() => save()} disabled={busy || !departmentId || !startDate || !endDate}>{busy && <Loader2 className="animate-spin" />} Save calendar</Button>
        <Button variant="outline" onClick={() => router.push("/academic-operations/calendar")} disabled={busy}>Cancel</Button>
      </div>
      <ImpactDialog pending={impact ? { impact } : null} busy={busy} onCancel={() => setImpact(null)} onConfirm={() => save(true)} />
    </div>
  );
}
