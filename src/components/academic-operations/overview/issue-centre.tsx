"use client";

import { AlertTriangle, ArrowUpRight, CalendarX2, ChevronDown, ClipboardX, Gauge, HeartPulse, OctagonAlert, TrendingDown, UserX } from "lucide-react";
import Link from "next/link";
import { useId, useState, type ComponentType } from "react";
import { cn } from "@/lib/utils";
import { ATTENTION_LABELS, type AttentionItem, type AttentionKind } from "@/modules/academic-operations/shared";

type Icon = ComponentType<{ className?: string; "aria-hidden"?: boolean }>;

const KIND_ORDER: AttentionKind[] = ["CAPACITY", "INCOMPLETE_TIMETABLE", "SCHEDULE_PACE", "ATTENDANCE", "UNMARKED", "NO_PLAN"];
const SHOWN = 3;

const KIND: Record<AttentionKind, { icon: Icon; summary: string; action: string; screen: "timetable" | "progress" | "plans" }> = {
  CAPACITY: { icon: Gauge, summary: "Required lectures may not fit the remaining free slots before the semester ends.", action: "Open timetable", screen: "timetable" },
  INCOMPLETE_TIMETABLE: { icon: CalendarX2, summary: "Required lectures have no live slot in the timetable.", action: "Open timetable", screen: "timetable" },
  SCHEDULE_PACE: { icon: TrendingDown, summary: "Completed lectures are behind what the schedule expects by today.", action: "Open progress", screen: "progress" },
  ATTENDANCE: { icon: HeartPulse, summary: "Students are below the attendance requirement in these subjects.", action: "Open progress", screen: "progress" },
  UNMARKED: { icon: ClipboardX, summary: "Classes that have already taken place were never marked completed or not conducted.", action: "Open timetable", screen: "timetable" },
  NO_PLAN: { icon: UserX, summary: "These sections have no lecture plan, so nothing can be scheduled or measured.", action: "Open lecture plans", screen: "plans" },
};

function Group({ kind, list, href }: { kind: AttentionKind; list: AttentionItem[]; href: (screen: string, sectionId: string) => string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const critical = list.some((i) => i.severity === "CRITICAL");
  const sections = new Set(list.map((i) => i.sectionId)).size;
  const meta = KIND[kind];
  const Severity = critical ? OctagonAlert : AlertTriangle;
  const visible = list.slice(0, SHOWN);
  const rest = list.slice(SHOWN);
  const line = (i: AttentionItem, n: number) => (
    <li key={n} className="min-w-0 text-sm">
      <Link href={href(meta.screen, i.sectionId)} className="font-medium outline-none hover:underline focus-visible:underline">
        Section {i.sectionName}{i.subjectCode ? ` · ${i.subjectCode}` : ""}
      </Link>
      <span className="text-muted-foreground"> · {i.message}</span>
    </li>
  );
  return (
    <article className={cn("flex min-w-0 flex-col rounded-md border border-l-[3px] bg-background/40 p-3 transition-colors hover:border-foreground/20", critical ? "border-l-chart-suspended" : "border-l-chart-pending")}>
      <header className="flex items-start gap-2">
        <meta.icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold">{ATTENTION_LABELS[kind]}</h3>
          <p className="text-xs text-muted-foreground">{list.length} finding(s) · {sections} section(s)</p>
        </div>
        <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium", critical ? "bg-chart-suspended/10 text-chart-suspended" : "bg-chart-pending/10 text-chart-pending")}>
          <Severity className="size-3" aria-hidden />
          {critical ? "Critical" : "Attention"}
        </span>
      </header>
      <p className="mt-2 text-xs text-muted-foreground">{meta.summary}</p>
      <ul className="mt-2 space-y-1">{visible.map(line)}</ul>
      {rest.length > 0 && (
        <div id={id} className={cn("grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
          <div className="overflow-hidden">
            <ul className="space-y-1 pt-1" inert={!open}>{rest.map((i, n) => line(i, SHOWN + n))}</ul>
          </div>
        </div>
      )}
      <footer className="mt-3 flex items-center justify-between gap-2 pt-1">
        {rest.length > 0 ? (
          <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)} className="inline-flex items-center gap-1 rounded text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
            <ChevronDown className={cn("size-3.5 transition-transform duration-200 motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
            {open ? "Show fewer" : `Show all ${list.length}`}
          </button>
        ) : (
          <span />
        )}
        <Link href={href(meta.screen, list[0].sectionId)} className="inline-flex items-center gap-1 rounded text-xs font-medium text-chart-3 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
          {meta.action}
          <ArrowUpRight className="size-3.5" aria-hidden />
        </Link>
      </footer>
    </article>
  );
}

/** Findings grouped by kind, most severe groups first. Every finding the report returns is listed; none is filtered out. */
export function IssueCentre({ items, base }: { items: AttentionItem[]; base: { academicYear?: string; semester?: string } }) {
  if (items.length === 0) return <p className="px-4 py-6 text-center text-sm text-muted-foreground">Nothing needs attention in this selection.</p>;
  const href = (screen: string, sectionId: string) => {
    const q = new URLSearchParams({ section: sectionId });
    if (base.academicYear) q.set("academicYear", base.academicYear);
    if (base.semester) q.set("semester", base.semester);
    return `/academic-operations/${screen}?${q.toString()}`;
  };
  const groups = KIND_ORDER.map((kind) => ({ kind, list: items.filter((i) => i.kind === kind) }))
    .filter((g) => g.list.length > 0)
    .sort((a, b) => Number(b.list.some((i) => i.severity === "CRITICAL")) - Number(a.list.some((i) => i.severity === "CRITICAL")));
  return (
    <div className="grid items-start gap-3 p-4 md:grid-cols-2 xl:grid-cols-3">
      {groups.map((g) => <Group key={g.kind} kind={g.kind} list={g.list} href={href} />)}
    </div>
  );
}
