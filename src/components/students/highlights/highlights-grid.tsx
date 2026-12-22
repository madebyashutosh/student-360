"use client";

import { Award, BadgeCheck, ChevronDown, Clock, Code2, Cpu, Flag, GraduationCap, HeartHandshake, Landmark, Lightbulb, Medal, Palette, Star, Trophy, ArrowUpRight, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useId, useState, type CSSProperties } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn, formatDate } from "@/lib/utils";
import type { Highlight, HighlightIcon } from "./highlights";

const ICONS: Record<HighlightIcon, LucideIcon> = {
  academic: GraduationCap,
  hackathon: Code2,
  technical: Cpu,
  sports: Trophy,
  cultural: Palette,
  leadership: Flag,
  award: Award,
  contribution: HeartHandshake,
  certification: BadgeCheck,
  other: Star,
  recognition: Medal,
  innovation: Lightbulb,
  service: HeartHandshake,
  representation: Landmark,
  discipline: Clock,
};
const SHOWN_PER_GROUP = 3;
const accentStyle = (n: number) => ({ "--badge": `var(--chart-${n})` }) as CSSProperties;
const when = (h: Highlight) => h.period ?? formatDate(new Date(`${h.date}T00:00:00Z`));

/** The category icon on a quiet tinted tile. Colour is a light accent only; the two record kinds differ by label and seal. */
function Mark({ h, size = "md" }: { h: Highlight; size?: "md" | "lg" }) {
  const Icon = ICONS[h.icon];
  return (
    <span style={accentStyle(h.accent)} className={cn("flex shrink-0 items-center justify-center rounded-md bg-[color-mix(in_oklab,var(--badge)_12%,transparent)] text-[var(--badge)] ring-1 ring-[color-mix(in_oklab,var(--badge)_25%,transparent)] ring-inset", size === "lg" ? "size-12" : "size-10")}>
      <Icon className={size === "lg" ? "size-6" : "size-5"} aria-hidden />
    </span>
  );
}

function Badge({ h, onOpen }: { h: Highlight; onOpen: () => void }) {
  const Seal = h.kind === "achievement" ? BadgeCheck : Landmark;
  return (
    <li className="min-w-0">
      <button type="button" onClick={onOpen} aria-label={`${h.title}, ${h.category}, ${h.verification}. Show details`} className="group flex w-full min-w-0 items-start gap-3 rounded-lg p-2 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none">
        <Mark h={h} />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 block text-sm leading-snug font-semibold">{h.title}</span>
          <span className="block truncate text-xs text-muted-foreground">{h.category}{h.issuer ? ` · ${h.issuer}` : ""}</span>
          <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
            <time dateTime={h.date}>{when(h)}</time>
            <span aria-hidden>·</span>
            <span className="inline-flex items-center gap-1"><Seal className={cn("size-3.5", h.kind === "achievement" ? "text-success" : "text-informational")} aria-hidden />{h.kind === "achievement" ? "Verified" : "Issued"}</span>
          </span>
        </span>
      </button>
    </li>
  );
}

function Details({ h, onClose }: { h: Highlight | null; onClose: () => void }) {
  return (
    <Dialog open={!!h} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        {h && (
          <>
            <DialogHeader>
              <div className="flex items-start gap-3">
                <Mark h={h} size="lg" />
                <div className="min-w-0">
                  <DialogTitle className="text-base leading-snug">{h.title}</DialogTitle>
                  <DialogDescription>{h.kind === "achievement" ? "Verified achievement" : "Institution-issued recognition"} · {h.category}</DialogDescription>
                </div>
              </div>
            </DialogHeader>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <div><dt className="text-xs text-muted-foreground">Date</dt><dd>{formatDate(new Date(`${h.date}T00:00:00Z`))}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Status</dt><dd className="inline-flex items-center gap-1">{h.verification}</dd></div>
              {h.details.map((d) => <div key={d.label} className="min-w-0"><dt className="text-xs text-muted-foreground">{d.label}</dt><dd className="break-words">{d.value}</dd></div>)}
            </dl>
            {h.note && <p className="whitespace-pre-wrap rounded-md border bg-muted/30 px-3 py-2 text-sm">{h.note}</p>}
            <Link href={h.href} className="inline-flex items-center gap-1 text-sm font-medium text-informational hover:underline">Open source record<ArrowUpRight className="size-3.5" aria-hidden /></Link>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Group({ title, items, expanded, onOpen, id }: { title: string; items: Highlight[]; expanded: boolean; onOpen: (h: Highlight) => void; id: string }) {
  if (items.length === 0) return null;
  const rest = items.slice(SHOWN_PER_GROUP);
  const grid = "grid gap-x-4 gap-y-1 sm:grid-cols-2 xl:grid-cols-3";
  return (
    <div>
      <h3 className="mb-1 px-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">{title} <span className="tabular-nums">· {items.length}</span></h3>
      <ul className={grid}>{items.slice(0, SHOWN_PER_GROUP).map((h) => <Badge key={h.id} h={h} onOpen={() => onOpen(h)} />)}</ul>
      {rest.length > 0 && (
        <div id={id} className={cn("grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none", expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
          <div className="overflow-hidden"><ul className={cn(grid, "pt-1")} inert={!expanded}>{rest.map((h) => <Badge key={h.id} h={h} onOpen={() => onOpen(h)} />)}</ul></div>
        </div>
      )}
    </div>
  );
}

/** Only rendered when there is something to show; an absence of badges leaves no trace on the profile. */
export function HighlightsGrid({ highlights }: { highlights: Highlight[] }) {
  const [open, setOpen] = useState<Highlight | null>(null);
  const [all, setAll] = useState(false);
  const id = useId();
  const achievements = highlights.filter((h) => h.kind === "achievement");
  const recognitions = highlights.filter((h) => h.kind === "recognition");
  const hidden = Math.max(0, achievements.length - SHOWN_PER_GROUP) + Math.max(0, recognitions.length - SHOWN_PER_GROUP);

  return (
    <div className="space-y-4">
      <Group title="Verified achievements" items={achievements} expanded={all} onOpen={setOpen} id={`${id}-a`} />
      <Group title="Institution-issued recognition" items={recognitions} expanded={all} onOpen={setOpen} id={`${id}-r`} />
      {hidden > 0 && (
        <button type="button" aria-expanded={all} aria-controls={`${id}-a ${id}-r`} onClick={() => setAll((v) => !v)} className="ml-2 inline-flex items-center gap-1 rounded-md px-1 py-0.5 text-xs font-medium text-informational outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
          <ChevronDown className={cn("size-3.5 transition-transform duration-200 motion-reduce:transition-none", all && "rotate-180")} aria-hidden />
          {all ? "Show fewer" : `Show ${hidden} more`}
        </button>
      )}
      <Details h={open} onClose={() => setOpen(null)} />
    </div>
  );
}
