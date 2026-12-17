export const ACADEMIC_FLOW_STEPS = [
  { label: "Institutional hierarchy", detail: "Schools, departments, programs and sections." },
  { label: "Semester definitions", detail: "The reusable semesters a department follows. They have no year." },
  { label: "Academic year", detail: "A session such as 2026-27. It appears once its first semester calendar is saved." },
  { label: "Semester calendars", detail: "Dates, working days and slots of one semester within one academic year." },
  { label: "Subject offerings", detail: "Subjects taught in a semester of an academic year." },
] as const;

export const SEMESTER_DEFINITION_NOTE = "This defines a reusable semester for the department. It does not create an academic year or an active academic period, and it needs no year. To schedule it, save a semester calendar under an academic year.";

export const CALENDAR_CREATION_NOTE = "The academic year (for example 2026-27) is created by saving its first semester calendar. The semester must already be defined for the department under Institutional Structure → Academic Periods.";

export function AcademicPeriodsGuide() {
  return (
    <section className="rounded-lg border bg-card" aria-labelledby="academic-flow">
      <h2 id="academic-flow" className="border-b px-4 py-2 text-sm font-semibold">How academic periods fit together</h2>
      <div className="grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <ol className="space-y-2 text-sm">
          {ACADEMIC_FLOW_STEPS.map((step, i) => (
            <li key={step.label} className="flex gap-3">
              <span aria-hidden className="flex size-5 shrink-0 items-center justify-center rounded-md border text-xs tabular-nums text-muted-foreground">{i + 1}</span>
              <span>
                <span className="font-medium">{step.label}</span>
                <span className="block text-xs text-muted-foreground">{step.detail}</span>
              </span>
            </li>
          ))}
        </ol>
        <dl className="space-y-3 text-sm">
          <div>
            <dt className="font-medium">Academic year</dt>
            <dd className="text-muted-foreground">A label such as 2026-27 for one academic session. It is not a separate setting: it is created by the calendars and offerings that use it.</dd>
          </div>
          <div>
            <dt className="font-medium">Semester definition</dt>
            <dd className="text-muted-foreground">The semester structure of a department, such as Semester 3. Defining one does not start a period or require an academic year.</dd>
          </div>
          <div>
            <dt className="font-medium">Semester calendar</dt>
            <dd className="text-muted-foreground">The dated instance of a semester definition within an academic year. Only calendars make lectures schedulable.</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
