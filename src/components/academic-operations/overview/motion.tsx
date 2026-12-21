import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";

/** One-shot entrance (fade + small rise). The animation itself is declared in globals.css and is off under reduced motion. */
export function Rise({ index = 0, fill, className, children }: { index?: number; fill?: boolean; className?: string; children: ReactNode }) {
  return (
    <div className={cn("ops-rise min-w-0", fill && "[&>*]:h-full", className)} style={{ "--ops-delay": `${index * 70}ms` } as CSSProperties}>
      {children}
    </div>
  );
}

/** Surface shared by the dashboard panels: border emphasis on hover, no movement. */
export const PANEL = "rounded-lg border bg-card transition-colors hover:border-foreground/20";
