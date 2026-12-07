import { AlertTriangle, CircleCheck, Info, OctagonAlert } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { faqAnchor, glossaryAnchor, headingId } from "@/modules/help/catalog";
import type { Block } from "@/modules/help/types";
import { CopyLinkButton, HelpLink } from "./copy-link";
import { Screenshot } from "./screenshot";

const CALLOUT_ICON = { info: Info, success: CircleCheck, warning: AlertTriangle, destructive: OctagonAlert } as const;

export function Steps({ items }: { items: string[] }) {
  return (
    <ol className="space-y-3">
      {items.map((text, i) => (
        <li key={text} className="flex gap-3 text-sm">
          <span
            aria-hidden
            className="flex size-6 shrink-0 items-center justify-center rounded-md border bg-muted text-xs font-semibold"
          >
            {i + 1}
          </span>
          <span className="pt-0.5 leading-relaxed">{text}</span>
        </li>
      ))}
    </ol>
  );
}

export function Callout({
  variant,
  title,
  children,
}: {
  variant: keyof typeof CALLOUT_ICON;
  title?: string;
  children: React.ReactNode;
}) {
  const Icon = CALLOUT_ICON[variant];
  return (
    <Alert variant={variant}>
      <Icon aria-hidden />
      {title && <AlertTitle>{title}</AlertTitle>}
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}

export function FaqList({ items, anchors = false }: { items: { q: string; a: string }[]; anchors?: boolean }) {
  return (
    <Accordion type="multiple" className="rounded-lg border px-4">
      {items.map((item, i) => (
        <AccordionItem key={item.q} value={item.q} id={anchors ? faqAnchor(i) : undefined} className="scroll-mt-20">
          <AccordionTrigger>{item.q}</AccordionTrigger>
          <AccordionContent>
            {item.a}
            {anchors && (
              <span className="mt-2 flex">
                <CopyLinkButton path={`/help/faq#${faqAnchor(i)}`} label={item.q} text="Copy link" size="xs" />
              </span>
            )}
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}

export function TroubleshootingList({ items }: { items: { problem: string; fix: string }[] }) {
  return (
    <Accordion type="multiple" className="rounded-lg border px-4">
      {items.map((item) => (
        <AccordionItem key={item.problem} value={item.problem}>
          <AccordionTrigger>{item.problem}</AccordionTrigger>
          <AccordionContent>{item.fix}</AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}

export function GlossaryList({ items, shareable = false }: { items: { term?: string; definition?: string }[]; shareable?: boolean }) {
  // Skip malformed entries so one bad item cannot take the page down.
  const valid = items.filter((g): g is { term: string; definition: string } => !!g?.term?.trim() && !!g?.definition?.trim());
  if (valid.length === 0) {
    return <p className="rounded-lg border px-4 py-6 text-sm text-muted-foreground">No glossary terms are available.</p>;
  }
  return (
    <dl className="divide-y rounded-lg border">
      {valid.map((g, i) => (
        <div key={`${i}-${g.term}`} id={glossaryAnchor(g.term)} className="scroll-mt-20 space-y-1 px-4 py-3">
          <dt className="flex items-center gap-1 text-sm font-semibold">
            {g.term}
            {shareable && <CopyLinkButton path={`/help/glossary#${glossaryAnchor(g.term)}`} label={g.term} />}
          </dt>
          <dd className="text-sm text-muted-foreground">{g.definition}</dd>
        </div>
      ))}
    </dl>
  );
}

export function H2({ children }: { children: string }) {
  return (
    <h2 id={headingId(children)} className="scroll-mt-20 border-b pb-1.5 text-base font-semibold">
      {children}
    </h2>
  );
}

export function BlockRenderer({ blocks }: { blocks: Block[] }) {
  return (
    <div className="space-y-4">
      {blocks.map((block, i) => {
        switch (block.type) {
          case "h2":
            return <H2 key={i}>{block.text}</H2>;
          case "p":
            return (
              <p key={i} className="text-sm leading-relaxed">
                {block.text}
              </p>
            );
          case "list":
            return (
              <ul key={i} className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed marker:text-muted-foreground">
                {block.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            );
          case "steps":
            return <Steps key={i} items={block.items} />;
          case "callout":
            return (
              <Callout key={i} variant={block.variant} title={block.title}>
                {block.text}
              </Callout>
            );
          case "route":
            return (
              <div key={i}>
                <HelpLink path={block.route} label={block.label ?? block.route} />
              </div>
            );
          case "screenshot":
            return <Screenshot key={i} {...block} />;
          case "faq":
            return <FaqList key={i} items={block.items} />;
          case "glossary":
            return <GlossaryList key={i} items={block.items} />;
          case "troubleshooting":
            return <TroubleshootingList key={i} items={block.items} />;
        }
      })}
    </div>
  );
}

export function headingsOf(blocks: Block[]): { id: string; text: string }[] {
  return blocks.flatMap((b) => (b.type === "h2" ? [{ id: headingId(b.text), text: b.text }] : []));
}
