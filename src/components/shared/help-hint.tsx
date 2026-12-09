import { CircleHelp } from "lucide-react";
import Link from "next/link";
import { HELP_LINKS, type HelpLinkKey } from "@/modules/help/links";

/** Unobtrusive contextual link to the article (and section) that explains the current screen or action. */
export function HelpHint({ to, label, variant = "link" }: { to: HelpLinkKey; label?: string; variant?: "link" | "icon" }) {
  const target = HELP_LINKS[to];
  if (variant === "icon") {
    return (
      <Link
        href={target.href}
        aria-label={`Help: ${label ?? target.label}`}
        title={label ?? target.label}
        className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <CircleHelp className="size-4" aria-hidden />
      </Link>
    );
  }
  return (
    <Link href={target.href} className="inline-flex items-center gap-1 rounded-md text-xs font-medium text-informational outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
      <CircleHelp className="size-3.5" aria-hidden />
      {label ?? target.label}
    </Link>
  );
}
