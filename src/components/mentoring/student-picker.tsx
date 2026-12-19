"use client";

import { ChevronsUpDown, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandItem, CommandList, CommandInput } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { apiRequest } from "@/lib/api/client";

export interface PickedStudent {
  id: string;
  name: string;
  institutionalId: string | null;
}

/**
 * Server-side student search. Mentors and administrators search within their mentoring scope;
 * `scope="students"` uses the general student scope (for faculty referrals).
 */
export function StudentPicker({ value, onChange, scope = "mentoring", id, invalid }: { value: PickedStudent | null; onChange: (s: PickedStudent) => void; scope?: "mentoring" | "students"; id?: string; invalid?: boolean }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [items, setItems] = useState<PickedStudent[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const query = new URLSearchParams({ q, ...(scope === "mentoring" ? { pageSize: "10" } : { size: "10" }) });
        if (scope === "mentoring") {
          const res = await apiRequest<{ items: { student: PickedStudent }[] }>(`/api/v1/mentoring/students?${query}`, "GET");
          if (!cancelled) setItems(res.items.map((r) => r.student));
        } else {
          const res = await apiRequest<{ items: PickedStudent[] }>(`/api/v1/students?${query}`, "GET");
          if (!cancelled) setItems(res.items);
        }
      } catch {
        if (!cancelled) setItems([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q, open, scope]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button id={id} variant="outline" role="combobox" aria-expanded={open} aria-invalid={invalid} className="w-full justify-between font-normal">
          <span className="truncate">{value ? `${value.name}${value.institutionalId ? ` · ${value.institutionalId}` : ""}` : "Search for a student"}</span>
          <ChevronsUpDown className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput placeholder="Name or institutional ID" value={q} onValueChange={setQ} />
          <CommandList>
            {loading ? <div className="flex items-center gap-2 px-3 py-4 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Searching…</div> : <CommandEmpty>No matching students</CommandEmpty>}
            {!loading && items.map((s) => (
              <CommandItem key={s.id} value={s.id} onSelect={() => { onChange(s); setOpen(false); }}>
                <span className="truncate">{s.name}</span>
                <span className="ml-auto font-mono text-xs text-muted-foreground">{s.institutionalId}</span>
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
