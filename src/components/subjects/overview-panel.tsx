import { Archive, CalendarRange, ClipboardCheck, Copy, FileClock, Layers, Library, LinkIcon, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { CountUp } from "@/components/academic-operations/overview/count-up";
import { PANEL, Rise } from "@/components/academic-operations/overview/motion";
import { cn } from "@/lib/utils";
import type { DuplicateGroup, SubjectOverview } from "@/modules/subjects";
import { DuplicateGroups } from "./duplicate-groups";

const GROW = (i: number) => ({ "--ops-delay": `${i * 90}ms` }) as React.CSSProperties;

function Kpi({ icon: Icon, label, value, href, tone, hint, children }: { icon: LucideIcon; label: string; value: number; href: string; tone: string; hint?: string; children?: ReactNode }) {
  return (
    <Link href={href} className={cn(PANEL, "group flex min-w-0 flex-col gap-1.5 px-4 py-3 outline-none focus-visible:ring-2 focus-visible:ring-ring")}>
      <span className="flex items-center gap-2 text-xs text-muted-foreground">
        <Icon className={cn("size-3.5", tone)} aria-hidden />
        {label}
      </span>
      <span className="text-2xl font-semibold tabular-nums leading-none"><CountUp value={value} /></span>
      {children}
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </Link>
  );
}

function Bar({ label, parts }: { label: string; parts: { label: string; value: number; className: string }[] }) {
  const total = parts.reduce((n, p) => n + p.value, 0);
  return (
    <div className="flex h-2 gap-px overflow-hidden rounded-md bg-muted" role="img" aria-label={`${label}: ${parts.map((p) => `${p.label} ${p.value}`).join(", ")}`}>
      {parts.map((p, i) => (
        <div key={p.label} title={`${p.label}: ${p.value}`} className={cn("ops-grow", p.className)} style={{ width: `${total ? (p.value / total) * 100 : 0}%`, ...GROW(i) }} />
      ))}
    </div>
  );
}

function Issue({ icon: Icon, tone, status, count, title, text, href, action }: { icon: LucideIcon; tone: "pending" | "info"; status: string; count: number; title: string; text: string; href: string; action: string }) {
  return (
    <article className={cn("flex min-w-0 flex-col gap-2 rounded-md border border-l-[3px] bg-background/40 p-3 transition-colors hover:border-foreground/20", tone === "pending" ? "border-l-chart-pending" : "border-l-chart-3")}>
      <header className="flex items-start gap-2">
        <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
        <h3 className="min-w-0 flex-1 text-sm font-semibold">{title}</h3>
        <span className={cn("shrink-0 rounded-md px-1.5 py-0.5 text-xs font-medium", tone === "pending" ? "bg-chart-pending/10 text-chart-pending" : "bg-chart-3/10 text-chart-3")}>{status}</span>
      </header>
      <p className="flex items-baseline gap-2"><span className="text-2xl font-semibold tabular-nums leading-none"><CountUp value={count} /></span><span className="text-xs text-muted-foreground">{count === 1 ? "record" : "records"}</span></p>
      <p className="text-xs text-muted-foreground">{text}</p>
      <Link href={href} className={cn("mt-auto text-xs font-medium hover:underline", tone === "pending" ? "text-chart-pending" : "text-chart-3")}>{action}</Link>
    </article>
  );
}

/** Catalogue summary, health, findings and possible duplicates. Every figure is the backend's own count. */
export function OverviewPanel({ overview, duplicates }: { overview: SubjectOverview; duplicates: DuplicateGroup[] }) {
  const { subjects } = overview;
  const totalSubjects = subjects.active + subjects.archived;
  const withPlan = Math.max(0, subjects.active - overview.withoutPublishedPlan);
  // Findings are different kinds of record (subjects, groups), so they are counted by kind and never added together.
  const needing = [overview.withoutOffering, overview.withoutPublishedPlan, overview.duplicateGroups].filter((n) => n > 0).length;

  return (
    <div className="space-y-4">
      <Rise index={0}>
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi icon={Library} label="Active subjects" value={subjects.active} href="/subjects?tab=catalogue" tone="text-chart-active" hint={totalSubjects ? `of ${totalSubjects} in the catalogue` : undefined}>
              {totalSubjects > 0 && <Bar label="Active and archived subjects" parts={[{ label: "Active", value: subjects.active, className: "bg-chart-active" }, { label: "Archived", value: subjects.archived, className: "bg-chart-inactive" }]} />}
            </Kpi>
          <Kpi icon={Archive} label="Archived subjects" value={subjects.archived} href="/subjects?tab=catalogue&status=archived" tone="text-muted-foreground" hint="Kept for history" />
          <Kpi icon={CalendarRange} label="Active offerings" value={overview.activeOfferings} href="/subjects?tab=offerings" tone="text-chart-3" hint="Subject offerings, not subjects" />
          <Kpi icon={FileClock} label="Draft lecture plans" value={overview.draftPlans} href="/subjects?tab=plans&status=DRAFT" tone={overview.draftPlans > 0 ? "text-chart-pending" : "text-muted-foreground"} hint={overview.draftPlans > 0 ? "Waiting to be published" : "None waiting"} />
        </dl>
      </Rise>

      <Rise index={1}>
        <section aria-labelledby="health" className={cn(PANEL, "p-4")}>
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="health" className="text-sm font-semibold">Catalogue health</h2>
            <p className="text-xs text-muted-foreground">{totalSubjects} subject(s) · {needing === 0 ? "nothing needs attention" : `${needing} kind(s) of finding need attention`}</p>
          </div>
          {totalSubjects === 0 ? (
            <p className="text-sm text-muted-foreground">No subjects in the catalogue yet.</p>
          ) : (
            <>
              <div className="flex h-3 gap-px overflow-hidden rounded-md bg-muted" role="img" aria-label={`Subjects: ${withPlan} active with a published lecture plan, ${overview.withoutPublishedPlan} active without one, ${subjects.archived} archived`}>
                {[
                  { label: "Active, published lecture plan", value: withPlan, className: "bg-chart-active" },
                  { label: "Active, no published lecture plan", value: overview.withoutPublishedPlan, className: "bg-chart-pending" },
                  { label: "Archived", value: subjects.archived, className: "bg-chart-inactive" },
                ].map((p, i) => <div key={p.label} title={`${p.label}: ${p.value}`} className={cn("ops-grow", p.className)} style={{ width: `${(p.value / totalSubjects) * 100}%`, ...GROW(i) }} />)}
              </div>
              <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
                {[
                  { label: "Active with a published lecture plan", value: withPlan, className: "bg-chart-active" },
                  { label: "Active without one", value: overview.withoutPublishedPlan, className: "bg-chart-pending" },
                  { label: "Archived", value: subjects.archived, className: "bg-chart-inactive" },
                ].map((p) => <li key={p.label} className="inline-flex items-center gap-1.5"><span className={cn("size-2.5 rounded-sm", p.className)} aria-hidden />{p.label} <b className="tabular-nums text-foreground">{p.value}</b></li>)}
              </ul>
              <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-t pt-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5"><LinkIcon className="size-3.5" aria-hidden />Active without an active offering <b className="tabular-nums text-foreground">{overview.withoutOffering}</b></span>
                <span className="inline-flex items-center gap-1.5"><Copy className="size-3.5" aria-hidden />Possible duplicate groups <b className="tabular-nums text-foreground">{overview.duplicateGroups}</b></span>
                <span>Subjects are counted here; offerings are counted separately above.</span>
              </p>
            </>
          )}
        </section>
      </Rise>

      <Rise index={2}>
        <section className={PANEL} aria-labelledby="attention">
          <h2 id="attention" className="border-b px-4 py-2 text-sm font-semibold">Needs attention</h2>
          {needing === 0 ? (
            <p className="flex items-center gap-2 px-4 py-4 text-sm text-muted-foreground"><ClipboardCheck className="size-4 text-chart-active" aria-hidden />Nothing needs attention.</p>
          ) : (
            <div className="grid gap-3 p-4 md:grid-cols-2 xl:grid-cols-3">
              {overview.withoutOffering > 0 && <Issue icon={Layers} tone="pending" status="Attention" count={overview.withoutOffering} title="Subjects without an active offering" text="Active subjects with no active offering cannot be used for attendance or allocation." href="/subjects?tab=catalogue" action="Open subject catalogue" />}
              {overview.withoutPublishedPlan > 0 && <Issue icon={FileClock} tone="pending" status="Attention" count={overview.withoutPublishedPlan} title="Subjects without a published lecture plan" text="Active subjects that have no published lecture plan version yet." href="/subjects?tab=catalogue&plan=none&pageSize=100" action="Show these subjects" />}
              {overview.duplicateGroups > 0 && <Issue icon={Copy} tone="info" status="Review" count={overview.duplicateGroups} title="Possible duplicate groups" text="Subjects sharing a code or a name. They are only possible duplicates and are never merged automatically." href="#duplicates" action="Review the groups below" />}
            </div>
          )}
        </section>
      </Rise>

      {duplicates.length > 0 && (
        <Rise index={3}>
          <section id="duplicates" className={PANEL} aria-labelledby="dups">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b px-4 py-2">
              <h2 id="dups" className="text-sm font-semibold">Possible duplicates</h2>
              <p className="text-xs text-muted-foreground">
                {duplicates.length} group(s) · {duplicates.filter((g) => g.reason === "code").length} sharing a code, {duplicates.filter((g) => g.reason === "name").length} sharing a name · a person decides
              </p>
            </div>
            <DuplicateGroups groups={duplicates} />
          </section>
        </Rise>
      )}
    </div>
  );
}
