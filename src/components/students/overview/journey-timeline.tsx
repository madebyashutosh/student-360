"use client";

import { Award, BadgeCheck, BookOpenCheck, Briefcase, CalendarDays, ChevronDown, GraduationCap, Handshake, Medal, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { cn, formatDate } from "@/lib/utils";
import type { JourneyItem, JourneyKind } from "./journey";

const KIND: Record<JourneyKind, { icon: LucideIcon; tone: string }> = {
  admission: { icon: GraduationCap, tone: "text-foreground bg-muted" },
  academic: { icon: BookOpenCheck, tone: "text-informational bg-informational/12" },
  achievement: { icon: Award, tone: "text-[var(--chart-4)] bg-[color-mix(in_oklab,var(--chart-4)_16%,transparent)]" },
  certification: { icon: BadgeCheck, tone: "text-[var(--chart-4)] bg-[color-mix(in_oklab,var(--chart-4)_16%,transparent)]" },
  recognition: { icon: Medal, tone: "text-[var(--chart-4)] bg-[color-mix(in_oklab,var(--chart-4)_16%,transparent)]" },
  event: { icon: CalendarDays, tone: "text-[var(--chart-6)] bg-[color-mix(in_oklab,var(--chart-6)_16%,transparent)]" },
  placement: { icon: Briefcase, tone: "text-success bg-success/12" },
  mentoring: { icon: Handshake, tone: "text-muted-foreground bg-muted" },
};
const SHOWN = 6;

function Row({ item, last }: { item: JourneyItem; last: boolean }) {
  const { icon: Icon, tone } = KIND[item.kind];
  const when = item.precision === "year" ? item.at.slice(0, 4) : formatDate(new Date(`${item.at}T00:00:00Z`));
  return (
    <li className="relative flex gap-3 pb-5 last:pb-0">
      {!last && <span aria-hidden className="absolute top-8 bottom-0 left-4 w-px -translate-x-1/2 bg-gradient-to-b from-border to-transparent" />}
      <span className={cn("z-10 flex size-8 shrink-0 items-center justify-center rounded-lg", tone)}><Icon className="size-4" aria-hidden /></span>
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="truncate text-sm font-medium">{item.title}</p>
        <p className="truncate text-xs text-muted-foreground"><time dateTime={item.at}>{when}</time>{item.detail ? ` · ${item.detail}` : ""}</p>
      </div>
    </li>
  );
}

/** Newest first, grouped under their year. A handful show until the viewer asks for the rest. */
export function JourneyTimeline({ items }: { items: JourneyItem[] }) {
  const [all, setAll] = useState(false);
  if (items.length === 0) return <p className="text-sm text-muted-foreground">No dated milestones have been recorded yet.</p>;
  const visible = all ? items : items.slice(0, SHOWN);
  const years = [...new Set(visible.map((i) => i.at.slice(0, 4)))];
  return (
    <div className="space-y-5">
      {years.map((year) => {
        const rows = visible.filter((i) => i.at.startsWith(year));
        return (
          <div key={year} className="grid grid-cols-[minmax(0,1fr)] gap-x-4 gap-y-2 sm:grid-cols-[3.5rem_minmax(0,1fr)]">
            <h3 className="text-sm font-bold tabular-nums text-muted-foreground sm:pt-1.5">{year}</h3>
            <ol>{rows.map((r, i) => <Row key={r.id} item={r} last={i === rows.length - 1} />)}</ol>
          </div>
        );
      })}
      {items.length > SHOWN && (
        <button type="button" aria-expanded={all} onClick={() => setAll((v) => !v)} className="inline-flex items-center gap-1 rounded-md px-1 py-0.5 text-xs font-medium text-informational outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
          <ChevronDown className={cn("size-3.5 transition-transform duration-200 motion-reduce:transition-none", all && "rotate-180")} aria-hidden />
          {all ? "Show fewer" : `Show all ${items.length} milestones`}
        </button>
      )}
    </div>
  );
}
