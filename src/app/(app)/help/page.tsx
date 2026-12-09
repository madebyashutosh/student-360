import { BookOpenCheck, CalendarCheck, CalendarClock, BookText, Network, CircleHelp, KeyRound, LayoutGrid, Rocket, ShieldCheck, UserCog, type LucideIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { HelpSearchButton, HelpSuggestions } from "@/components/help/help-search";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { requirePageActor } from "@/modules/access";
import { CATEGORIES, getMyAccess, getHelpContext } from "@/modules/help";
import { STATUS_BADGE, STATUS_LABELS, type AccountStatus } from "@/modules/users/shared";

export const metadata: Metadata = { title: "Help · Student 360" };

const ICONS: Record<string, LucideIcon> = { BookOpenCheck, CalendarCheck, CalendarClock, Network, Rocket, UserCog, LayoutGrid, ShieldCheck, KeyRound, CircleHelp, BookText };

export default async function HelpHomePage() {
  const actor = await requirePageActor();
  const [my, ctx] = await Promise.all([getMyAccess(actor), getHelpContext(actor)]);
  const visible = new Set(ctx.articles.map((a) => a.id));
  const suggestions = ["static:getting-started", "guide:structure-overview", "guide:academics-overview", "page:my-access", "static:faq"].filter((id) => visible.has(id));
  const available = my.rows.filter((r) => !r.restriction);
  const restricted = my.rows.filter((r) => r.restriction);
  const status = my.status as AccountStatus;

  return (
    <div className="space-y-8">
      <section className="space-y-4 border-b pb-8">
        <h1 className="text-2xl font-bold">How can we help you?</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Guides for your role, how each module works, and answers to common questions. Search shows only what you are allowed to see.
        </p>
        <div className="max-w-xl">
          <HelpSearchButton variant="hero" />
        </div>
        <HelpSuggestions ids={suggestions} />
      </section>

      <section aria-labelledby="summary" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="summary" className="text-base font-semibold">Your access at a glance</h2>
          <Link href="/help/my-access" className="text-sm font-medium text-informational hover:underline">
            View my effective permissions
          </Link>
        </div>
        <div className="grid gap-4 rounded-lg border bg-card p-4 md:grid-cols-3">
          <div className="space-y-1.5">
            <p className="text-xs text-muted-foreground">Role</p>
            <div className="flex flex-wrap gap-1.5">
              {my.roles.length ? my.roles.map((r) => <Badge key={r.role} variant="outline">{r.label}</Badge>) : <span className="text-sm">No role assigned</span>}
            </div>
            <p className="pt-2 text-xs text-muted-foreground">Account status</p>
            <StatusBadge status={STATUS_BADGE[status] ?? "neutral"}>{STATUS_LABELS[status] ?? my.status}</StatusBadge>
          </div>
          <div className="space-y-1.5">
            <p className="text-xs text-muted-foreground">Available modules ({available.length})</p>
            <ul className="space-y-1 text-sm">
              {available.length === 0 && <li className="text-muted-foreground">None</li>}
              {available.map((r) => (
                <li key={r.key} className="flex items-center gap-2">
                  <span className="truncate">{r.name}</span>
                  {!r.implemented && <StatusBadge status="info">Not yet available</StatusBadge>}
                </li>
              ))}
            </ul>
          </div>
          <div className="space-y-1.5">
            <p className="text-xs text-muted-foreground">Restricted modules ({restricted.length})</p>
            <ul className="space-y-1 text-sm text-muted-foreground">
              {restricted.length === 0 && <li>None</li>}
              {restricted.map((r) => (
                <li key={r.key} className="truncate">
                  {r.name}
                  {r.restriction === "disabled" ? " · disabled" : ""}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section aria-labelledby="categories" className="space-y-3">
        <h2 id="categories" className="text-base font-semibold">Browse by topic</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {CATEGORIES.map((c) => {
            const Icon = ICONS[c.icon] ?? CircleHelp;
            return (
              <Link key={c.id} href={c.href} className="flex gap-3 rounded-lg border bg-card p-4 hover:bg-muted/40">
                <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{c.title}</span>
                  <span className="block text-xs text-muted-foreground">{c.description}</span>
                </span>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
