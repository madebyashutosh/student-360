"use client";

import { format } from "date-fns";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { DatePicker } from "@/components/shared/date-picker";

const toParam = (d: Date | undefined) => (d ? format(d, "yyyy-MM-dd") : "");
const fromParam = (v: string | null) => {
  const m = v?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : undefined;
};

/** From / to dates kept in the URL (`from`, `to` as YYYY-MM-DD) so server-rendered lists stay linkable. */
export function DateRangeFilter({ fromLabel = "From date", toLabel = "To date" }: { fromLabel?: string; toLabel?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [, startTransition] = useTransition();

  const set = (key: "from" | "to", date: Date | undefined) => {
    const next = new URLSearchParams(params.toString());
    if (date) next.set(key, toParam(date));
    else next.delete(key);
    next.delete("page");
    startTransition(() => router.replace(`${pathname}?${next}`, { scroll: false }));
  };

  const from = fromParam(params.get("from"));
  const to = fromParam(params.get("to"));
  return (
    <div className="flex items-center gap-1">
      <DatePicker className="h-8 w-40" placeholder={fromLabel} value={from} onChange={(d) => set("from", d)} />
      <DatePicker className="h-8 w-40" placeholder={toLabel} value={to} onChange={(d) => set("to", d)} />
      {(from || to) && (
        <button
          type="button"
          className="px-1 text-xs text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => {
            const next = new URLSearchParams(params.toString());
            next.delete("from");
            next.delete("to");
            next.delete("page");
            startTransition(() => router.replace(`${pathname}?${next}`, { scroll: false }));
          }}
        >
          Clear dates
        </button>
      )}
    </div>
  );
}
