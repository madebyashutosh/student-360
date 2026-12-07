"use client";

import { ChevronDown } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { pickActiveSection } from "./toc-logic";

export interface TocItem {
  id: string;
  text: string;
}

/** Sticky app header (3rem) plus breathing room; matches the `scroll-mt-20` on headings. */
const ACTIVATION_LINE = 88;
const SCROLL_LOCK_MS = 700;

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Tracks which heading is current using an IntersectionObserver; recomputes only when headings cross the band. */
function useActiveSection(ids: string[]) {
  const [active, setActive] = useState<string | null>(null);
  const activeRef = useRef<string | null>(null);
  const lockUntil = useRef(0);
  const key = ids.join("|");

  const commit = useCallback((next: string | null) => {
    if (activeRef.current === next) return;
    activeRef.current = next;
    setActive(next);
  }, []);

  const recompute = useCallback(() => {
    if (Date.now() < lockUntil.current) return;
    const sections = key
      .split("|")
      .flatMap((id) => {
        const el = id ? document.getElementById(id) : null;
        return el ? [{ id, top: el.getBoundingClientRect().top }] : [];
      });
    const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
    commit(pickActiveSection(sections, ACTIVATION_LINE, atBottom));
  }, [key, commit]);

  const scrollToId = useCallback(
    (id: string, behavior: ScrollBehavior) => {
      const el = document.getElementById(id);
      if (!el) return;
      lockUntil.current = Date.now() + SCROLL_LOCK_MS;
      commit(id);
      el.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : behavior, block: "start" });
      window.setTimeout(() => {
        lockUntil.current = 0;
        recompute();
      }, SCROLL_LOCK_MS);
    },
    [commit, recompute],
  );

  useEffect(() => {
    const targets = key.split("|").flatMap((id) => {
      const el = id ? document.getElementById(id) : null;
      return el ? [el] : [];
    });
    if (targets.length === 0) return;

    const observer = new IntersectionObserver(recompute, {
      // A band from just under the header to ~45% down the viewport; crossings trigger a recompute.
      rootMargin: `-${ACTIVATION_LINE}px 0px -55% 0px`,
    });
    targets.forEach((el) => observer.observe(el));

    const fromHash = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (id && targets.some((el) => el.id === id)) scrollToId(id, "smooth");
      else recompute();
    };
    window.addEventListener("popstate", fromHash);
    window.addEventListener("hashchange", fromHash);
    recompute();
    if (window.location.hash) commit(decodeURIComponent(window.location.hash.slice(1)));

    return () => {
      observer.disconnect();
      window.removeEventListener("popstate", fromHash);
      window.removeEventListener("hashchange", fromHash);
    };
  }, [key, recompute, scrollToId, commit]);

  const select = useCallback(
    (id: string) => {
      window.history.pushState(null, "", `#${id}`);
      scrollToId(id, "smooth");
    },
    [scrollToId],
  );

  return { active, select };
}

function TocLinks({ items, active, onSelect }: { items: TocItem[]; active: string | null; onSelect: (id: string) => void }) {
  return (
    <ul className="space-y-1 border-l">
      {items.map((t) => {
        const current = active === t.id;
        return (
          <li key={t.id}>
            <a
              href={`#${t.id}`}
              aria-current={current ? "location" : undefined}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                e.preventDefault();
                onSelect(t.id);
              }}
              className={cn(
                "-ml-px block rounded-r-md border-l-2 py-0.5 pl-3 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                current
                  ? "border-informational font-medium text-informational"
                  : "border-transparent text-muted-foreground hover:border-foreground hover:text-foreground",
              )}
            >
              {t.text}
            </a>
          </li>
        );
      })}
    </ul>
  );
}

/** "On this page": sticky sidebar on wide screens, a collapsible list above the article on narrow ones. */
export function ArticleToc({ items }: { items: TocItem[] }) {
  const { active, select } = useActiveSection(items.map((i) => i.id));
  if (items.length < 2) return null;
  const current = items.find((i) => i.id === active);

  return (
    <>
      <details className="group order-first rounded-lg border bg-card text-sm xl:hidden">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 truncate">
            On this page
            {current && <span className="font-normal text-muted-foreground"> · {current.text}</span>}
          </span>
          <ChevronDown aria-hidden className="size-4 shrink-0 transition-transform group-open:rotate-180" />
        </summary>
        <nav aria-label="On this page" className="border-t px-3 py-2">
          <TocLinks items={items} active={active} onSelect={select} />
        </nav>
      </details>
      <aside className="hidden xl:block">
        <nav aria-label="On this page" className="sticky top-16 space-y-1.5 text-sm">
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">On this page</p>
          <TocLinks items={items} active={active} onSelect={select} />
        </nav>
      </aside>
    </>
  );
}
