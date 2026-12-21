"use client";

import { Children, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** First rows always visible; the rest expand smoothly. Nothing is dropped, only collapsed. */
export function MoreList({ children, shown = 4, noun }: { children: ReactNode; shown?: number; noun: string }) {
  const items = Children.toArray(children);
  const [open, setOpen] = useState(false);
  return (
    <div>
      <ul className="divide-y">{items.slice(0, shown)}</ul>
      {items.length > shown && (
        <>
          <div className={cn("grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
            <div className="overflow-hidden"><ul className="divide-y border-t" inert={!open}>{items.slice(shown)}</ul></div>
          </div>
          <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="w-full border-t px-4 py-2 text-left text-xs text-informational outline-none hover:underline focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
            {open ? "Show fewer" : `Show ${items.length - shown} more ${noun}`}
          </button>
        </>
      )}
    </div>
  );
}
