"use client";

import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import { StatusBadge } from "@/components/shared/status-badge";
import { toneStatus } from "@/components/dashboard/tone";
import { Calendar } from "@/components/ui/calendar";
import { Skeleton } from "@/components/ui/skeleton";
import type { CalendarEntry } from "@/modules/dashboard/shared";

const toIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fromIso = (iso: string) => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));

const subscribe = () => () => undefined;

/**
 * A month calendar: days with entries are marked; picking a day lists its entries beside it. It depends on the viewer's
 * clock and locale (which day is "today", how day labels are written), so it renders after hydration, behind a placeholder.
 */
export function ScheduleCalendar(props: { entries: CalendarEntry[]; month: string; empty: string }) {
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  return mounted ? <MonthView {...props} /> : <Skeleton className="m-3 h-72" aria-label="Loading calendar" />;
}

function MonthView({ entries, month, empty }: { entries: CalendarEntry[]; month: string; empty: string }) {
  const byDate = useMemo(() => {
    const map = new Map<string, CalendarEntry[]>();
    for (const e of entries) map.set(e.date, [...(map.get(e.date) ?? []), e]);
    return map;
  }, [entries]);
  const today = toIso(new Date());
  const initial = byDate.has(today) ? today : [...byDate.keys()].sort().find((d) => d >= today) ?? today;
  const [selected, setSelected] = useState<string>(initial);
  const [shown, setShown] = useState<Date>(fromIso(selected.startsWith(month) ? selected : `${month}-01`));
  const marked = useMemo(() => [...byDate.keys()].map(fromIso), [byDate]);
  const list = byDate.get(selected) ?? [];

  return (
    <div className="grid gap-0 md:grid-cols-[auto_minmax(0,1fr)]">
      <Calendar
        mode="single"
        selected={fromIso(selected)}
        onSelect={(d) => d && setSelected(toIso(d))}
        month={shown}
        onMonthChange={setShown}
        modifiers={{ marked }}
        modifiersClassNames={{ marked: "font-semibold underline decoration-informational decoration-2 underline-offset-4" }}
        className="mx-auto md:mx-0"
      />
      <div className="min-w-0 border-t md:border-t-0 md:border-l">
        <p className="border-b px-4 py-2 text-xs font-medium text-muted-foreground">
          {fromIso(selected).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
        </p>
        {list.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">{entries.length === 0 ? empty : "Nothing scheduled on this day."}</p>
        ) : (
          <ul className="divide-y">
            {list.map((e) => (
              <li key={e.id} className="flex items-center gap-3 px-4 py-2.5">
                <div className="min-w-0 flex-1">
                  {e.href ? (
                    <Link href={e.href} className="block truncate text-sm font-medium hover:underline">
                      {e.title}
                    </Link>
                  ) : (
                    <p className="truncate text-sm font-medium">{e.title}</p>
                  )}
                  {e.subtitle && <p className="truncate text-xs text-muted-foreground">{e.subtitle}</p>}
                </div>
                {e.badge && <StatusBadge status={toneStatus(e.badge.tone)}>{e.badge.label}</StatusBadge>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
