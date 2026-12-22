import { Check } from "lucide-react";
import { StatusBadge } from "@/components/shared/status-badge";
import { UserAvatar } from "@/components/shared/user-avatar";
import { cn, formatDate } from "@/lib/utils";
import { ACADEMIC_STATUS_BADGE, ACADEMIC_STATUS_LABELS, type StudentProfileView } from "@/modules/students";
import { STATUS_LABELS } from "@/modules/users";
import { STATUS_BADGE } from "@/modules/users";

type Step = { label: string; value: string | null; state: "done" | "current" | "upcoming" };

/** Only milestones the record supports; no progress percentage, because the programme length is not stored. */
function journeySteps(student: StudentProfileView, semestersCompleted: number | null): Step[] {
  const graduated = student.academicStatus === "GRADUATED";
  return [
    { label: "Admission", value: String(student.admissionYear), state: "done" },
    ...(semestersCompleted !== null ? [{ label: "Progression", value: semestersCompleted > 0 ? `${semestersCompleted} semester${semestersCompleted === 1 ? "" : "s"} with results` : "No results yet", state: semestersCompleted > 0 ? ("done" as const) : ("upcoming" as const) }] : []),
    { label: "Current semester", value: student.semester ? `Semester ${student.semester}` : null, state: graduated ? "done" : "current" },
    { label: "Graduation", value: graduated ? "Graduated" : "Not yet", state: graduated ? "done" : "upcoming" },
  ];
}

function programLine(student: StudentProfileView): string {
  const program = student.program?.name;
  const dept = student.department?.name;
  if (program && dept && !program.toLowerCase().includes(dept.toLowerCase())) return `${program} · ${dept}`;
  return program ?? dept ?? "Programme not assigned";
}

function Meta({ label, children, mono }: { label: string; children: React.ReactNode; mono?: boolean }) {
  if (!children) return null;
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{label}</dt>
      <dd title={typeof children === "string" ? children : undefined} className={cn("text-sm leading-snug font-medium", mono ? "truncate font-mono" : "line-clamp-2 break-words")}>{children}</dd>
    </div>
  );
}

/**
 * The signature header: a layered surface with the identity up front and the institutional journey as a rail along
 * its base. The arcs are decorative and sit behind the content.
 */
export function StudentHero({
  student,
  semestersCompleted,
  pendingVerification,
  actions,
}: {
  student: StudentProfileView;
  semestersCompleted: number | null;
  /** Null when the viewer cannot see verification state. */
  pendingVerification: number | null;
  actions?: React.ReactNode;
}) {
  const steps = journeySteps(student, semestersCompleted);
  return (
    <section aria-label="Student identity" className="relative isolate overflow-hidden rounded-lg border bg-sidebar">
      <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(50rem_20rem_at_100%_-30%,color-mix(in_oklab,var(--informational)_10%,transparent),transparent_60%)]" />
      <div className="flex flex-col gap-5 p-5 sm:flex-row sm:p-6">
        <UserAvatar name={student.name} image={student.image} className="size-24 shrink-0 self-start border-2 border-card text-2xl sm:size-28" />
        <div className="min-w-0 flex-1 space-y-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <h1 className="min-w-0 text-2xl font-bold tracking-tight break-words">{student.name}</h1>
              <StatusBadge status={ACADEMIC_STATUS_BADGE[student.academicStatus]}>{ACADEMIC_STATUS_LABELS[student.academicStatus]}</StatusBadge>
            </div>
            <p className="text-sm font-medium">{programLine(student)}</p>
            <p className="text-sm text-muted-foreground">{student.school?.name ?? "School not recorded"}</p>
            {student.institutionalId && (
              <p className="inline-flex items-center gap-2 rounded-md border bg-background/60 px-2 py-1 text-sm">
                <span className="text-xs text-muted-foreground">Student ID</span>
                <span className="font-mono font-semibold tracking-wide">{student.institutionalId}</span>
              </p>
            )}
          </div>
          <dl className="grid gap-x-6 gap-y-2.5 border-t pt-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(8.5rem, 1fr))" }}>
            <Meta label="Admission no." mono>{student.admissionNumber}</Meta>
            <Meta label="Admitted">{student.admissionDate ? formatDate(student.admissionDate) : String(student.admissionYear)}</Meta>
            <Meta label="Batch">{student.admissionYear}</Meta>
            <Meta label="Section">{student.section ? `Section ${student.section}` : null}</Meta>
            <Meta label="Semester">{student.semester ? `Semester ${student.semester}` : null}</Meta>
            <div className="min-w-0">
              <dt className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Account</dt>
              <dd className="pt-0.5"><StatusBadge status={STATUS_BADGE[student.accountStatus]}>{STATUS_LABELS[student.accountStatus]}</StatusBadge></dd>
            </div>
            {pendingVerification !== null && (
              <div className="min-w-0">
                <dt className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Records</dt>
                <dd className="pt-0.5">{pendingVerification > 0 ? <StatusBadge status="pending">{pendingVerification} awaiting verification</StatusBadge> : <StatusBadge status="success">Verified</StatusBadge>}</dd>
              </div>
            )}
          </dl>
        </div>
        {actions && <div className="shrink-0 sm:self-start">{actions}</div>}
      </div>

      <ol aria-label="Institutional journey" className="grid grid-cols-2 border-t bg-background/40 backdrop-blur-sm sm:[grid-template-columns:repeat(var(--steps),minmax(0,1fr))]" style={{ "--steps": steps.length } as React.CSSProperties}>
        {steps.map((s, i) => {
          const next = steps[i + 1];
          return (
            <li key={s.label} aria-current={s.state === "current" ? "step" : undefined} className="relative min-w-0 px-3 pt-4 pb-3 sm:px-5">
              {next && <span aria-hidden className={cn("absolute hidden sm:block top-[1.4375rem] right-[-0.5rem] left-[calc(0.75rem+1.125rem+0.25rem)] h-px sm:right-[-1rem] sm:left-[calc(1.25rem+1.125rem+0.25rem)]", next.state === "upcoming" ? "bg-[repeating-linear-gradient(90deg,var(--border)_0_4px,transparent_4px_8px)]" : "bg-success/60")} />}
              <span className={cn("relative flex size-[1.125rem] items-center justify-center rounded-md border bg-background", s.state === "done" && "border-success/60 bg-success/15 text-success", s.state === "current" && "border-informational text-informational ring-4 ring-informational/15", s.state === "upcoming" && "border-dashed text-muted-foreground")}>
                {s.state === "done" ? <Check className="size-3" aria-hidden /> : <span aria-hidden className="size-1.5 rounded-sm bg-current" />}
              </span>
              <p className="mt-2 truncate text-xs font-semibold">{s.label}</p>
              <p className="truncate text-xs text-muted-foreground">{s.value ?? "—"}</p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
