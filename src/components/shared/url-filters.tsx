"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { SearchInput } from "@/components/shared/search-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export interface UrlFilter {
  key: string;
  label: string;
  /** Text of the "no filter" option. */
  all: string;
  options: { value: string; label: string }[];
  width?: string;
}

const ALL = "__all__";

/** Search + filters stored in the URL so server-rendered lists stay linkable, and page resets on change. */
export function UrlFilters({ filters, searchLabel = "Search", children }: { filters: UrlFilter[]; searchLabel?: string | null; children?: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [, startTransition] = useTransition();
  const [q, setQ] = useState(params.get("q") ?? "");

  const push = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    next.delete("page");
    startTransition(() => router.replace(`${pathname}?${next}`, { scroll: false }));
  };

  useEffect(() => {
    if (q === (params.get("q") ?? "")) return;
    const t = setTimeout(() => push({ q }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- push closes over the latest params; only typing should retrigger
  }, [q]);

  return (
    <div className="flex flex-wrap items-center gap-2">
      {searchLabel !== null && <SearchInput className="w-full sm:w-64" aria-label={searchLabel} placeholder={searchLabel} value={q} onValueChange={setQ} />}
      {filters.map((f) => (
        <Select key={f.key} value={params.get(f.key) || ALL} onValueChange={(v) => push({ [f.key]: v === ALL ? "" : v })}>
          <SelectTrigger className={f.width ?? "w-44"} aria-label={f.label}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{f.all}</SelectItem>
            {f.options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
          </SelectContent>
        </Select>
      ))}
      {children && <div className="ml-auto flex items-center gap-2">{children}</div>}
    </div>
  );
}
