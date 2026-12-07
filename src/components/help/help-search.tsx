"use client";

import { CornerDownLeft, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import type { SearchEntry } from "@/modules/help/types";

interface SearchContextValue {
  entries: SearchEntry[];
  open: () => void;
}

const SearchContext = createContext<SearchContextValue | null>(null);

function useHelpSearch() {
  const ctx = useContext(SearchContext);
  if (!ctx) throw new Error("HelpSearchProvider is missing");
  return ctx;
}

/** Every word must appear in the entry; title matches rank first. Substring matching keeps results predictable. */
function rank(entries: SearchEntry[], query: string): SearchEntry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return entries.filter((e) => e.group !== "FAQs" && e.group !== "Glossary");
  return entries
    .map((e) => {
      const title = e.title.toLowerCase();
      const haystack = `${title} ${e.description} ${e.keywords.join(" ")}`.toLowerCase();
      if (!words.every((w) => haystack.includes(w))) return null;
      return { e, score: words.reduce((n, w) => n + (title.includes(w) ? 2 : 0), 0) };
    })
    .filter((r): r is { e: SearchEntry; score: number } => r !== null)
    .sort((a, b) => b.score - a.score)
    .map((r) => r.e);
}

/**
 * Searches only the entries the server sent, which were already filtered by the viewer's access,
 * so nothing restricted is ever in the browser. Opens with the button, Ctrl/⌘ + K or "/".
 */
export function HelpSearchProvider({ entries, children }: { entries: SearchEntry[]; children: React.ReactNode }) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const open = useCallback(() => setIsOpen(true), []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const typing = !!target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) {
        e.preventDefault();
        setIsOpen((v) => !v);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const [query, setQuery] = useState("");
  const groups = useMemo(() => {
    const map = new Map<string, SearchEntry[]>();
    for (const e of rank(entries, query)) map.set(e.group, [...(map.get(e.group) ?? []), e]);
    return [...map.entries()];
  }, [entries, query]);

  const value = useMemo(() => ({ entries, open }), [entries, open]);

  return (
    <SearchContext.Provider value={value}>
      {children}
      <CommandDialog
        open={isOpen}
        onOpenChange={(v) => {
          setIsOpen(v);
          if (!v) setQuery("");
        }}
        commandProps={{ shouldFilter: false }}
        title="Search documentation"
        description="Search guides, roles, modules, FAQs and glossary terms."
      >
        <CommandInput placeholder="Search documentation…" value={query} onValueChange={setQuery} />
        <CommandList className="max-h-96">
          <CommandEmpty>No results. Try a role, a module name or a word like “password”.</CommandEmpty>
          {groups.map(([group, items]) => (
            <CommandGroup key={group} heading={group}>
              {items.map((e) => (
                <CommandItem
                  key={e.id}
                  value={e.id}
                  onSelect={() => {
                    setIsOpen(false);
                    setQuery("");
                    router.push(e.href);
                  }}
                  className="flex-col items-start gap-0.5"
                >
                  <span className="flex w-full items-center justify-between gap-2 text-sm font-medium">
                    {e.title}
                    <CornerDownLeft aria-hidden className="size-3 text-muted-foreground" />
                  </span>
                  <span className="line-clamp-1 text-xs text-muted-foreground">{e.description}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
        </CommandList>
      </CommandDialog>
    </SearchContext.Provider>
  );
}

export function HelpSearchButton({ variant }: { variant: "hero" | "compact" }) {
  const { open } = useHelpSearch();
  if (variant === "compact") {
    return (
      <Button type="button" variant="outline" size="sm" onClick={open} className="w-full justify-start text-muted-foreground sm:w-64">
        <Search /> Search docs
        <kbd className="ml-auto hidden rounded-sm border px-1 font-mono text-[10px] sm:inline">⌘K</kbd>
      </Button>
    );
  }
  return (
    <button
      type="button"
      onClick={open}
      className="flex h-12 w-full items-center gap-3 rounded-md border bg-card px-4 text-left text-sm text-muted-foreground outline-none hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Search aria-hidden className="size-5" />
      <span className="flex-1">Search guides, roles, modules and FAQs</span>
      <kbd className="hidden rounded-sm border px-1.5 py-0.5 font-mono text-xs sm:inline">⌘K</kbd>
    </button>
  );
}

/** Quick links to common answers; only ids present in the viewer's index are shown. */
export function HelpSuggestions({ ids }: { ids: string[] }) {
  const { entries } = useHelpSearch();
  const items = ids.flatMap((id) => entries.find((e) => e.id === id) ?? []);
  if (items.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="text-muted-foreground">Popular:</span>
      {items.map((e) => (
        <Link key={e.id} href={e.href} className="rounded-md border bg-card px-2 py-1 hover:bg-muted/50">
          {e.title}
        </Link>
      ))}
    </div>
  );
}
