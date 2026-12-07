"use client";

import { Check, Copy } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";

/** A route shown as code with a copy button, optionally linking to the page. */
export function CopyRoute({ route, label, href }: { route: string; label?: string; href?: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(route);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <span className="inline-flex max-w-full items-center gap-1 rounded-md border bg-muted/40 py-0.5 pr-0.5 pl-2 text-xs">
      {label && <span className="text-muted-foreground">{label}</span>}
      {href ? (
        <Link href={href} className="truncate font-mono text-informational hover:underline">
          {route}
        </Link>
      ) : (
        <code className="truncate font-mono">{route}</code>
      )}
      <Button type="button" variant="ghost" size="icon-xs" onClick={copy} aria-label={`Copy ${route}`}>
        {copied ? <Check /> : <Copy />}
      </Button>
    </span>
  );
}
