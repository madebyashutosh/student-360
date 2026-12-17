"use client";

import { AlertTriangle, CalendarDays, Plus } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { EmptyState } from "@/components/shared/empty-state";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { FilterOptions, GenerationPreview, LectureView, PlanSummary } from "@/modules/academic-operations/shared";
import type { TimetableData } from "@/modules/academic-operations/timetable";
import { AddClassDialog } from "./add-class-dialog";
import { ClassDrawer } from "./class-drawer";
import { TypeTag, formatDay } from "./ops-ui";
import { TimetableGenerator } from "./timetable-generator";
import type { TimetableView } from "./timetable-toolbar";
import { DayAgenda, MonthView, SemesterView, WeekView } from "./timetable-views";

interface Props {
  view: TimetableView;
  date: string;
  today: string;
  data: TimetableData;
  options: FilterOptions;
  /** Server-computed: what the viewer's role can do. The server enforces it again on every request. */
  caps: { manage: boolean; staff: boolean; facultyOnly: boolean };
  plans: PlanSummary[];
  calendarContext: { calendarId: string; departmentId: string; academicYear: string; semester: number } | null;
  weekStartDate: string;
  semesterRange: { start: string; end: string } | null;
  draft: GenerationPreview | null;
  latestPublished: { id: string; version: number } | null;
  sections: { id: string; label: string }[];
  /** Past classes still waiting to be marked, for people who can complete them. */
  overdue: LectureView[];
}

/** The Timetable page's interactive part: the four views, the class drawer, Add class and the generator. */
export function TimetableWorkspace({ view, date, today, data, options, caps, plans, calendarContext, weekStartDate, semesterRange, draft, latestPublished, sections, overdue }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState<{ date?: string; slotId?: string } | null>(null);
  const [showGenerator, setShowGenerator] = useState(!!draft);
  const slots = data.calendar?.slots ?? [];
  const showFaculty = caps.staff && !caps.facultyOnly;
  const canAdd = caps.manage && !!calendarContext && !!data.calendar;

  function toDay(next: string) {
    const q = new URLSearchParams(params.toString());
    q.set("view", "day");
    q.set("date", next);
    router.replace(`${pathname}?${q.toString()}`);
  }

  const common = { lectures: data.lectures, days: data.days, slots, showFaculty, onOpen: setOpenId, onDay: toDay, onAdd: canAdd ? (d: string, slotId?: string) => setAdding({ date: d, slotId }) : undefined };

  return (
    <div className="space-y-4">
      {caps.manage && (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={() => setAdding({})} disabled={!canAdd}><Plus /> Add class</Button>
          {calendarContext && <Button size="sm" variant="outline" onClick={() => setShowGenerator((v) => !v)} aria-expanded={showGenerator}>{showGenerator ? "Hide timetable generator" : "Generate timetable"}</Button>}
          {data.unscheduled && data.unscheduled.sessions > 0 && (
            <span className="text-sm text-muted-foreground">
              <span className="font-semibold tabular-nums text-foreground">{data.unscheduled.sessions}</span> required session(s) are not scheduled yet
              {data.unscheduled.plans.length > 0 && ` (${data.unscheduled.plans.slice(0, 3).map((p) => `${p.subjectCode} ${p.sectionName}: ${p.sessions}`).join(", ")}${data.unscheduled.plans.length > 3 ? "…" : ""})`}
            </span>
          )}
        </div>
      )}

      {caps.manage && calendarContext && data.calendar && showGenerator && (
        <TimetableGenerator
          key={calendarContext.calendarId + (draft?.id ?? "")}
          calendarId={calendarContext.calendarId}
          calendarLabel={data.calendar.label}
          initial={draft}
          sections={sections}
          latestPublished={latestPublished}
          slots={slots}
          rooms={options.rooms}
        />
      )}

      {overdue.length > 0 && (
        <Alert variant="warning">
          <AlertTriangle />
          <AlertTitle>{overdue.length} past class(es) are not marked yet</AlertTitle>
          <AlertDescription>
            <ul className="mt-1 space-y-0.5">
              {overdue.slice(0, 6).map((l) => (
                <li key={l.id}>
                  <button type="button" className="inline-flex flex-wrap items-center gap-1.5 text-left hover:underline" onClick={() => setOpenId(l.id)}>
                    <span className="font-mono text-xs">{l.subjectCode}</span> <TypeTag type={l.type} /> Section {l.sectionName} · {formatDay(l.date)}
                  </button>
                </li>
              ))}
            </ul>
            {overdue.length > 6 && <p className="pt-1 text-xs">and {overdue.length - 6} more. Filter by status “Scheduled” and an earlier week to find them.</p>}
          </AlertDescription>
        </Alert>
      )}

      {view === "day" ? (
        <DayAgenda date={date} lectures={data.lectures} days={data.days} showFaculty={showFaculty} onOpen={setOpenId} onAdd={common.onAdd} />
      ) : view === "month" ? (
        <MonthView month={date.slice(0, 7)} today={today} unscheduledSessions={data.unscheduled?.sessions ?? 0} {...common} />
      ) : view === "semester" ? (
        semesterRange ? (
          <SemesterView lectures={data.lectures} days={data.days} range={semesterRange} onDay={toDay} />
        ) : (
          <EmptyState icon={CalendarDays} title="No classes scheduled" description={caps.manage ? "Generate and publish a timetable, or add a class, to schedule lectures." : "No classes have been scheduled yet."} />
        )
      ) : (
        <WeekView start={weekStartDate} {...common} />
      )}

      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span>Solid border: required class</span>
        <span>Dashed border with “Extra”: extra class, not counted as required</span>
        <span className="flex items-center gap-1"><TypeTag type="THEORY" /> theory</span>
        <span className="flex items-center gap-1"><TypeTag type="PRACTICAL" /> practical</span>
        <span>Left strip: blue scheduled, green completed, red cancelled, amber not conducted</span>
      </p>

      <ClassDrawer lectureId={openId} slots={slots} rooms={options.rooms} onClose={() => setOpenId(null)} onChanged={() => router.refresh()} />
      {canAdd && calendarContext && (
        <AddClassDialog
          open={!!adding}
          onOpenChange={(o) => !o && setAdding(null)}
          calendar={calendarContext}
          plans={plans}
          options={options}
          slots={slots}
          initial={adding ?? undefined}
          onDone={(id) => {
            setAdding(null);
            setOpenId(id);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
