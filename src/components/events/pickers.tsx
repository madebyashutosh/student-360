"use client";

import { ChevronsUpDown, Loader2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { apiRequest } from "@/lib/api/client";
import { formatDate } from "@/lib/utils";
import { EVENT_CATEGORY_LABELS, type EventCategory } from "@/modules/events/shared";
import { StudentPicker, type PickedStudent } from "@/components/mentoring/student-picker";

export interface PickedEvent {
  id: string;
  name: string;
  startDate: string | Date;
  category: EventCategory;
}

/** Server-side event search for forms that link a record to an institutional event. */
export function EventPicker({ value, onChange, id, invalid, clearable }: { value: PickedEvent | null; onChange: (e: PickedEvent | null) => void; id?: string; invalid?: boolean; clearable?: boolean }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [items, setItems] = useState<PickedEvent[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await apiRequest<PickedEvent[]>(`/api/v1/events/search?${new URLSearchParams({ q })}`, "GET");
        if (!cancelled) setItems(res);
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
  }, [q, open]);

  return (
    <div className="flex gap-1">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button id={id} type="button" variant="outline" role="combobox" aria-expanded={open} aria-invalid={invalid} className="min-w-0 flex-1 justify-between font-normal">
            <span className="truncate">{value ? value.name : "Search for an event"}</span>
            <ChevronsUpDown className="opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
          <Command shouldFilter={false}>
            <CommandInput placeholder="Event name" value={q} onValueChange={setQ} />
            <CommandList>
              {loading ? <div className="flex items-center gap-2 px-3 py-4 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Searching…</div> : <CommandEmpty>No matching events</CommandEmpty>}
              {!loading && items.map((e) => (
                <CommandItem key={e.id} value={e.id} onSelect={() => { onChange(e); setOpen(false); }}>
                  <span className="truncate">{e.name}</span>
                  <span className="ml-auto shrink-0 text-xs text-muted-foreground">{EVENT_CATEGORY_LABELS[e.category]} · {formatDate(e.startDate)}</span>
                </CommandItem>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {clearable && value && <Button type="button" variant="ghost" size="icon" aria-label="Clear selected event" onClick={() => onChange(null)}><X /></Button>}
    </div>
  );
}

/** Several students at once: pick, add to the list, repeat. Duplicates are ignored. */
export function MultiStudentPicker({ value, onChange, id, invalid }: { value: PickedStudent[]; onChange: (s: PickedStudent[]) => void; id?: string; invalid?: boolean }) {
  return (
    <div className="space-y-2">
      <StudentPicker id={id} scope="students" value={null} invalid={invalid} onChange={(s) => !value.some((v) => v.id === s.id) && onChange([...value, s])} />
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Selected students">
          {value.map((s) => (
            <li key={s.id} className="flex items-center gap-1 rounded-md border bg-muted/40 py-0.5 pr-0.5 pl-2 text-sm">
              <span className="max-w-48 truncate">{s.name}</span>
              <span className="font-mono text-xs text-muted-foreground">{s.institutionalId}</span>
              <Button type="button" variant="ghost" size="icon" className="size-6" aria-label={`Remove ${s.name}`} onClick={() => onChange(value.filter((v) => v.id !== s.id))}><X className="size-3" /></Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
