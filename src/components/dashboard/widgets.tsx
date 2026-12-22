import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { DashboardTable } from "@/components/dashboard/dashboard-table";
import { ScheduleCalendar } from "@/components/dashboard/schedule-calendar";
import { TONE_BAR, toneStatus } from "@/components/dashboard/tone";
import { TrendChart } from "@/components/dashboard/trend-chart";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { BarRow, ListItem, TimelineEntry, Widget } from "@/modules/dashboard/shared";

const SPAN = { full: "lg:col-span-6", half: "lg:col-span-3", third: "lg:col-span-2" } as const;

function Empty({ text }: { text: string }) {
  return <p className="px-4 py-6 text-sm text-muted-foreground">{text}</p>;
}

function Row({ item }: { item: ListItem }) {
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{item.title}</span>
        {item.subtitle && <span className="block truncate text-xs text-muted-foreground">{item.subtitle}</span>}
      </span>
      {item.meta && <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{item.meta}</span>}
      {item.badge && <StatusBadge status={toneStatus(item.badge.tone)}>{item.badge.label}</StatusBadge>}
    </>
  );
  const cls = "flex items-center gap-3 px-4 py-2.5";
  return item.href ? (
    <Link href={item.href} className={cn(cls, "outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset")}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function Bars({ rows, empty }: { rows: BarRow[]; empty: string }) {
  if (!rows.length) return <Empty text={empty} />;
  const largest = Math.max(1, ...rows.map((r) => r.max ?? r.value));
  return (
    <ul className="space-y-3 px-4 py-3">
      {rows.map((r) => {
        const width = Math.min(100, Math.max(0, (r.value / (r.max ?? largest)) * 100));
        const inner = (
          <>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate">{r.label}</span>
              <span className={cn("shrink-0 text-xs font-medium tabular-nums", "text-muted-foreground")}>{r.display ?? r.value}</span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-sm bg-muted" role="presentation">
              <div className={cn("h-full rounded-sm", TONE_BAR[r.tone ?? "info"])} style={{ width: `${width}%` }} />
            </div>
            {r.hint && <p className="mt-0.5 text-xs text-muted-foreground">{r.hint}</p>}
          </>
        );
        return (
          <li key={r.key}>
            {r.href ? (
              <Link href={r.href} className="block rounded-sm outline-none hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring">
                {inner}
              </Link>
            ) : (
              inner
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Timeline({ items, empty }: { items: TimelineEntry[]; empty: string }) {
  if (!items.length) return <Empty text={empty} />;
  return (
    <ol className="px-4 py-3">
      {items.map((e, i) => (
        <li key={e.id} className="relative flex gap-3 pb-4 last:pb-0">
          {i < items.length - 1 && <span className="absolute top-3 bottom-0 left-[3px] w-px bg-border" aria-hidden />}
          <span className={cn("mt-1.5 size-[7px] shrink-0 rounded-sm", TONE_BAR[e.tone ?? "neutral"])} aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-sm">
              {e.href ? (
                <Link href={e.href} className="hover:underline">
                  {e.title}
                </Link>
              ) : (
                e.title
              )}
            </p>
            {e.detail && <p className="truncate text-xs text-muted-foreground">{e.detail}</p>}
            <p className="text-xs text-muted-foreground">
              {e.actor ? `${e.actor} · ` : ""}
              <time dateTime={e.at} suppressHydrationWarning>
                {new Date(e.at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
              </time>
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function Body({ widget }: { widget: Widget }) {
  const b = widget.body;
  switch (b.kind) {
    case "list":
      return b.items.length ? <div className="divide-y">{b.items.map((i) => <Row key={i.id} item={i} />)}</div> : <Empty text={b.empty} />;
    case "bars":
      return <Bars rows={b.rows} empty={b.empty} />;
    case "trend":
      return b.points.some((p) => p.value !== null) ? (
        <div className="px-4 py-3">
          <TrendChart points={b.points} unit={b.unit} threshold={b.threshold} title={widget.title} />
        </div>
      ) : (
        <Empty text={b.empty} />
      );
    case "table":
      return <DashboardTable columns={b.columns} rows={b.rows} filterable={b.filterable} empty={b.empty} />;
    case "timeline":
      return <Timeline items={b.items} empty={b.empty} />;
    case "calendar":
      return <ScheduleCalendar entries={b.entries} month={b.month} empty={b.empty} />;
  }
}

/** Shared widget header: title and subtitle grouped left, the "View all" action pinned right on the title line. */
function WidgetHeader({ id, title, description, href }: { id: string; title: string; description?: string; href?: string }) {
  return (
    <CardHeader className="flex items-start justify-between gap-3">
      <div className="min-w-0 flex-1 space-y-0.5">
        <CardTitle id={id} className="truncate">
          {title}
        </CardTitle>
        {description && <CardDescription className="line-clamp-2">{description}</CardDescription>}
      </div>
      {href && (
        <Link href={href} className="flex h-5 shrink-0 items-center gap-1 rounded-sm text-xs font-medium whitespace-nowrap text-informational outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
          View all <ArrowRight className="size-3" aria-hidden />
        </Link>
      )}
    </CardHeader>
  );
}

export function WidgetCard({ widget }: { widget: Widget }) {
  return (
    <Card className={cn("min-w-0 overflow-hidden", SPAN[widget.width ?? "half"])} aria-labelledby={`w-${widget.key}`}>
      <WidgetHeader id={`w-${widget.key}`} title={widget.title} description={widget.description} href={widget.href} />
      <CardContent className="p-0">
        <Body widget={widget} />
      </CardContent>
    </Card>
  );
}
