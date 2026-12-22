"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ModuleIcon } from "@/components/shared/module-icon";
import { Button } from "@/components/ui/button";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut } from "@/components/ui/command";
import type { NavModule } from "@/modules/access/shared";

interface StudentHit {
  id: string;
  name: string;
  institutionalId: string | null;
  program: { name: string } | null;
  section: string | null;
  admissionYear: number;
}

/** Cmd/Ctrl+K: jump to any module the user can open, or find a student (the server scopes the search). */
export function CommandMenu({ nav }: { nav: NavModule[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [students, setStudents] = useState<StudentHit[]>([]);
  const canSearchStudents = nav.some((n) => n.key === "students");
  const requestId = useRef(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (!canSearchStudents || q.length < 2) return;
    const id = ++requestId.current;
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/v1/students?q=${encodeURIComponent(q)}&size=10`);
        if (!res.ok || id !== requestId.current) return;
        const body = (await res.json()) as { data: { items: StudentHit[] } };
        if (id === requestId.current) setStudents(body.data.items);
      } catch {
        /* search is a convenience; failing quietly leaves the module list usable */
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query, canSearchStudents]);

  const go = useCallback(
    (href: string) => {
      setOpen(false);
      router.push(href);
    },
    [router],
  );

  const shown = query.trim().length >= 2 ? students : [];

  return (
    <>
      <Button variant="outline" size="sm" className="hidden h-8 w-56 justify-start gap-2 text-muted-foreground md:inline-flex" onClick={() => setOpen(true)} aria-label="Search (Ctrl or Command K)">
        <Search aria-hidden />
        <span className="flex-1 text-left font-normal">Search…</span>
        <kbd className="rounded-sm border bg-muted px-1 font-mono text-[10px]">⌘K</kbd>
      </Button>
      <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setOpen(true)} aria-label="Search">
        <Search />
      </Button>
      <CommandDialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) { setQuery(""); setStudents([]); } }} title="Search" description="Jump to a page or find a student">
        <CommandInput placeholder={canSearchStudents ? "Search pages or students…" : "Search pages…"} value={query} onValueChange={setQuery} />
        <CommandList>
          <CommandEmpty>No results found.</CommandEmpty>
          {shown.length > 0 && (
            <CommandGroup heading="Students">
              {shown.map((s) => (
                <CommandItem key={s.id} value={`${s.name} ${s.institutionalId ?? ""} ${query}`} onSelect={() => go(`/students/${s.id}`)}>
                  <span className="min-w-0 flex-1 truncate">{s.name}</span>
                  <span className="truncate font-mono text-xs text-muted-foreground">{s.institutionalId ?? `${s.admissionYear}`}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          <CommandGroup heading="Go to">
            {nav.map((n) => (
              <CommandItem key={n.key} value={`${n.name} ${n.key}`} onSelect={() => go(n.route)}>
                <ModuleIcon name={n.icon} />
                {n.name}
                {n.key === "dashboard" && <CommandShortcut>Home</CommandShortcut>}
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}
