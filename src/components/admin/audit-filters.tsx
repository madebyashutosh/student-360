"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { Input } from "@/components/ui/input";
import { SearchInput } from "@/components/shared/search-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AUDIT_ACTIONS, AUDIT_ACTION_LABELS, AUDIT_TARGET_LABELS, AUDIT_TARGET_TYPES, type AuditTargetType } from "@/modules/audit/shared";

const ALL = "all";

export function AuditFilters({ hiddenTargets = [] }: { hiddenTargets?: readonly AuditTargetType[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [actor, setActor] = useState(params.get("actor") ?? "");
  const [targetId, setTargetId] = useState(params.get("targetId") ?? "");

  function apply(next: Record<string, string | null>) {
    const search = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) {
      if (v) search.set(k, v);
      else search.delete(k);
    }
    search.delete("page");
    router.push(`${pathname}?${search.toString()}`);
  }

  const active = ["q", "action", "targetType", "actor", "targetId", "from", "to"].some((k) => params.get(k));

  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        apply({ q: q.trim() || null, actor: actor.trim() || null, targetId: targetId.trim() || null });
      }}
    >
      <SearchInput
        value={q}
        onValueChange={setQ}
        onClear={() => {
          if (params.get("q")) apply({ q: null });
        }}
        placeholder="Search summary, actor or target"
        aria-label="Search audit logs"
        className="w-full sm:w-72"
        inputClassName="h-8"
      />
      <Select value={params.get("action") ?? ALL} onValueChange={(v) => apply({ action: v === ALL ? null : v })}>
        <SelectTrigger size="sm" className="w-56" aria-label="Filter by action">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>All actions</SelectItem>
          {AUDIT_ACTIONS.map((a) => (
            <SelectItem key={a} value={a}>
              {AUDIT_ACTION_LABELS[a]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={params.get("targetType") ?? ALL} onValueChange={(v) => apply({ targetType: v === ALL ? null : v })}>
        <SelectTrigger size="sm" className="w-48" aria-label="Filter by module">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>All modules</SelectItem>
          {AUDIT_TARGET_TYPES.filter((t) => !hiddenTargets.includes(t)).map((t) => (
            <SelectItem key={t} value={t}>
              {AUDIT_TARGET_LABELS[t]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Input value={actor} onChange={(e) => setActor(e.target.value)} placeholder="Actor email or ID" aria-label="Filter by actor" className="h-8 w-48" />
      <Input value={targetId} onChange={(e) => setTargetId(e.target.value)} placeholder="Record ID" aria-label="Filter by record reference" className="h-8 w-48 font-mono" />
      <DateRangeFilter />
      <Button type="submit" size="sm" variant="outline" className="h-8">
        Search
      </Button>
      {active && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-8"
          onClick={() => {
            setQ("");
            setActor("");
            setTargetId("");
            router.push(pathname);
          }}
        >
          Clear filters
        </Button>
      )}
    </form>
  );
}
