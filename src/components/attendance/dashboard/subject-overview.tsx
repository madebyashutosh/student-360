"use client";

import { AlertTriangle, ArrowUpRight, CheckCircle2, CircleDashed, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { formatPercent } from "@/components/attendance/attendance-ui";
import { SearchInput } from "@/components/shared/search-input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { AttendanceDashboard } from "@/modules/attendance/shared";

type Subject = AttendanceDashboard["subjectStats"][number];
type StatusFilter = "all" | "attention" | "on-track" | "not-evaluated";
type Sort = "code" | "low" | "high" | "below";

const PAGE = 12;
const SORTS: { value: Sort; label: string }[] = [
  { value: "code", label: "Sort: subject code" },
  { value: "low", label: "Attendance, lowest first" },
  { value: "high", label: "Attendance, highest first" },
  { value: "below", label: "Most students below threshold" },
];
const STATUSES: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "All subjects" },
  { value: "attention", label: "Needs attention" },
  { value: "on-track", label: "All eligible" },
  { value: "not-evaluated", label: "Not yet evaluated" },
];

/** Presentation of the backend's own counts: no evaluated pairs = not evaluated; any below = attention. */
function statusOf(s: Subject): Exclude<StatusFilter, "all"> {
  return s.evaluated === 0 ? "not-evaluated" : s.below > 0 ? "attention" : "on-track";
}

const nullsLast = (a: number | null, b: number | null, dir: 1 | -1) => (a === null ? (b === null ? 0 : 1) : b === null ? -1 : dir * (a - b));

function Card({ s, href }: { s: Subject; href: string }) {
  const status = statusOf(s);
  const tone = { attention: { icon: AlertTriangle, text: "text-chart-pending", bar: "bg-chart-pending", label: "Needs attention", edge: "border-l-chart-pending" }, "on-track": { icon: CheckCircle2, text: "text-chart-active", bar: "bg-chart-active", label: "All eligible", edge: "border-l-chart-active" }, "not-evaluated": { icon: CircleDashed, text: "text-muted-foreground", bar: "bg-chart-inactive", label: "Not yet evaluated", edge: "border-l-border" } }[status];
  const Icon = tone.icon;
  return (
    <li className={cn("flex min-w-0 flex-col gap-2 rounded-md border border-l-[3px] bg-card p-3 transition-colors hover:border-foreground/20", tone.edge)}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-mono text-xs text-muted-foreground">{s.code}</p>
          <h3 className="line-clamp-2 text-sm font-medium" title={s.name}>{s.name}</h3>
        </div>
        <span className={cn("inline-flex shrink-0 items-center gap-1 text-xs font-medium", tone.text)}><Icon className="size-3.5" aria-hidden />{tone.label}</span>
      </div>
      {s.percent === null ? (
        <p className="min-h-[3.25rem] text-xs text-muted-foreground">Not yet evaluated: no attendance data is available yet.</p>
      ) : (
        <div className="min-h-[3.25rem] space-y-1.5">
          <p className="text-2xl font-semibold leading-none tabular-nums">{formatPercent(s.percent)}</p>
          <div className="h-1.5 overflow-hidden rounded-md bg-muted" role="img" aria-label={`${s.code} attendance ${formatPercent(s.percent)}`}>
            <div className={cn("h-full rounded-md transition-[width] duration-500 motion-reduce:transition-none", tone.bar)} style={{ width: `${Math.min(100, s.percent)}%` }} />
          </div>
          {status === "not-evaluated" && <p className="text-xs text-muted-foreground">No threshold applies, so eligibility is not evaluated.</p>}
        </div>
      )}
      <dl className="mt-auto flex items-center justify-between gap-2 border-t pt-2 text-xs text-muted-foreground">
        <div><dt className="sr-only">Sessions</dt><dd>{s.sessions} session{s.sessions === 1 ? "" : "s"}</dd></div>
        <div><dt className="sr-only">Below threshold</dt><dd className={cn(status === "attention" && "font-medium text-chart-pending")}>{s.evaluated === 0 ? "No evaluated students" : `${s.below} of ${s.evaluated} below`}</dd></div>
        <Link href={href} className="inline-flex items-center gap-0.5 rounded font-medium text-informational outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">Details<ArrowUpRight className="size-3" aria-hidden /></Link>
      </dl>
    </li>
  );
}

/** Subject cards with search, status filter and sort over the subjects the page's own filters already selected. */
export function SubjectOverview({ subjects, linkBase }: { subjects: Subject[]; linkBase: string }) {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [sort, setSort] = useState<Sort>("code");
  const [shown, setShown] = useState(PAGE);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return subjects
      .filter((s) => (!needle || s.code.toLowerCase().includes(needle) || s.name.toLowerCase().includes(needle)) && (status === "all" || statusOf(s) === status))
      .sort((a, b) => {
        const by = sort === "low" ? nullsLast(a.percent, b.percent, 1) : sort === "high" ? nullsLast(a.percent, b.percent, -1) : sort === "below" ? b.below - a.below : 0;
        return by || a.code.localeCompare(b.code);
      });
  }, [subjects, q, status, sort]);
  const dirty = q !== "" || status !== "all" || sort !== "code";
  const reset = () => { setQ(""); setStatus("all"); setSort("code"); setShown(PAGE); };
  const href = (id: string) => {
    const q = new URLSearchParams(linkBase);
    q.set("subject", id);
    return `/attendance/eligibility?${q}`;
  };

  return (
    <section aria-labelledby="subjects" className="rounded-lg border bg-card">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b px-4 py-2.5">
        <h2 id="subjects" className="text-sm font-semibold">Subject-wise attendance</h2>
        <p className="text-xs text-muted-foreground" aria-live="polite">{list.length === subjects.length ? `${subjects.length} subject(s)` : `${list.length} of ${subjects.length} subject(s)`}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <SearchInput className="w-full sm:w-64" aria-label="Search subjects by code or name" placeholder="Search code or name" value={q} onValueChange={(v) => { setQ(v); setShown(PAGE); }} />
        <Select value={status} onValueChange={(v) => { setStatus(v as StatusFilter); setShown(PAGE); }}>
          <SelectTrigger className="w-44" aria-label="Filter by status"><SelectValue /></SelectTrigger>
          <SelectContent>{STATUSES.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={sort} onValueChange={(v) => setSort(v as Sort)}>
          <SelectTrigger className="w-56" aria-label="Sort subjects"><SelectValue /></SelectTrigger>
          <SelectContent>{SORTS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
        </Select>
        {dirty && <Button variant="ghost" onClick={reset}><X /> Clear</Button>}
      </div>
      {list.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-muted-foreground">{subjects.length === 0 ? "No subjects with allocated students in this selection." : "No subjects match the search and filters."}</p>
      ) : (
        <>
          <ul className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">{list.slice(0, shown).map((s) => <Card key={s.subjectId} s={s} href={href(s.subjectId)} />)}</ul>
          {list.length > shown && (
            <div className="flex items-center justify-between gap-2 border-t px-4 py-2.5 text-xs text-muted-foreground">
              <span>Showing {shown} of {list.length}</span>
              <Button variant="outline" onClick={() => setShown((n) => n + PAGE)}>Show {Math.min(PAGE, list.length - shown)} more</Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
