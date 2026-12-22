"use client";

import { useEffect, useState } from "react";

function greetingFor(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

/** Greeting and date use the viewer's local clock, so they are filled in after hydration. */
export function Greeting({ name }: { name: string }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const id = window.setInterval(tick, 60_000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <div className="min-w-0">
      <h1 className="truncate text-2xl font-bold tracking-tight">
        {now ? greetingFor(now.getHours()) : "Welcome"}, {name}
      </h1>
      <p className="h-5 text-sm text-muted-foreground" suppressHydrationWarning>
        {now?.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
      </p>
    </div>
  );
}
