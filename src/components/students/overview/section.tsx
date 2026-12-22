import { ArrowUpRight, type LucideIcon } from "lucide-react";
import Link from "next/link";

/** One chapter of the dossier: an anchor, a heading and a hairline above it. No surrounding box. */
export function Section({ id, icon: Icon, title, note, href, linkLabel, children }: { id: string; icon: LucideIcon; title: string; note?: string; href?: string; linkLabel?: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-20 border-t pt-6 first:border-t-0 first:pt-0">
      <header className="mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <h2 id={`${id}-h`} className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          <Icon className="size-[1.125rem] text-muted-foreground" aria-hidden />
          {title}
        </h2>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
        {href && (
          <Link href={href} className="ml-auto inline-flex items-center gap-1 rounded-md text-xs font-medium text-informational outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
            {linkLabel ?? "Open records"}
            <ArrowUpRight className="size-3.5" aria-hidden />
          </Link>
        )}
      </header>
      {children}
    </section>
  );
}

export function Quiet({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

/** A figure with its caption beneath; used in inline summary rows rather than boxed tiles. */
export function Figure({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="min-w-0" title={hint}>
      <dd className="text-xl leading-none font-semibold tabular-nums">{value}</dd>
      <dt className="mt-1 truncate text-xs text-muted-foreground">{label}</dt>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div role="status" aria-label="Loading" className={`animate-pulse rounded-lg bg-muted/50 motion-reduce:animate-none ${className ?? "h-32"}`} />;
}
