"use client";

import { Check, Copy, ExternalLink } from "lucide-react";
import Link from "next/link";
import { createContext, useContext, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { buildAbsoluteUrl } from "@/lib/absolute-url";
import { copyText } from "@/lib/clipboard";

const OriginContext = createContext<string | null>(null);

/** Supplies the configured application origin (resolved on the server) to every link in the Help Center. */
export function HelpLinkProvider({ origin, children }: { origin: string | null; children: React.ReactNode }) {
  return <OriginContext.Provider value={origin}>{children}</OriginContext.Provider>;
}

/** Absolute URL for a path using the configured origin; falls back to the current browser origin. */
function useAbsoluteUrl() {
  const origin = useContext(OriginContext);
  return (path: string) => {
    const configured = buildAbsoluteUrl(origin, path);
    if (configured) return { url: configured, fallback: false };
    const browser = typeof window === "undefined" ? null : buildAbsoluteUrl(window.location.origin, path);
    return { url: browser, fallback: true };
  };
}

function IconAction({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

/** Copies the full, shareable URL for `path`. `label` names the target for assistive technology. */
export function CopyLinkButton({
  path,
  label,
  text,
  size = "icon-xs",
}: {
  path: string;
  label: string;
  /** Visible text for the labelled variant; omit for an icon-only button. */
  text?: string;
  size?: "icon-xs" | "xs";
}) {
  const resolve = useAbsoluteUrl();
  const [copied, setCopied] = useState(false);

  async function copy() {
    const { url, fallback } = resolve(path);
    if (!url) {
      toast.error("Couldn't build a shareable link. Copy the address from your browser instead.");
      return;
    }
    if (!(await copyText(url))) {
      toast.error("Couldn't copy automatically.", { description: url });
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
    if (fallback) {
      toast.warning("Link copied using this browser's address", {
        description: "The application URL isn't configured, so the link may not work outside this network.",
      });
    } else {
      toast.success("Link copied", { description: url });
    }
  }

  const Icon = copied ? Check : Copy;
  const button = text ? (
    <Button type="button" variant="outline" size="xs" onClick={copy} aria-label={`Copy link to ${label}`}>
      <Icon aria-hidden /> {copied ? "Copied" : text}
    </Button>
  ) : (
    <Button type="button" variant="ghost" size={size} onClick={copy} aria-label={`Copy link to ${label}`}>
      <Icon aria-hidden />
    </Button>
  );
  return <IconAction label={copied ? "Copied" : "Copy link"}>{button}</IconAction>;
}

/** A friendly link label with Open (new tab) and Copy link actions. Pass `href={undefined}` for non-navigable targets. */
export function HelpLink({
  path,
  label,
  prefix,
  openable = true,
}: {
  path: string;
  label: string;
  /** Small muted lead-in, e.g. "Page". */
  prefix?: string;
  openable?: boolean;
}) {
  const resolve = useAbsoluteUrl();
  const { url } = resolve(path);
  return (
    <span className="inline-flex max-w-full items-center gap-0.5 rounded-md border bg-muted/40 py-0.5 pr-0.5 pl-2 text-xs">
      {prefix && <span className="mr-1 text-muted-foreground">{prefix}</span>}
      {openable ? (
        <Link href={path} className="truncate font-medium text-informational hover:underline">
          {label}
        </Link>
      ) : (
        <span className="truncate font-medium">{label}</span>
      )}
      {openable && url && (
        <IconAction label="Open in new tab">
          <Button asChild variant="ghost" size="icon-xs">
            <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${label} in a new tab`}>
              <ExternalLink aria-hidden />
            </a>
          </Button>
        </IconAction>
      )}
      {openable && <CopyLinkButton path={path} label={label} />}
    </span>
  );
}
