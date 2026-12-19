"use client";

import { SectionTabs } from "@/components/shared/section-tabs";

export interface EventsNavLink {
  href: string;
  label: string;
  exact?: boolean;
  count?: number;
}

export function EventsNav({ links }: { links: EventsNavLink[] }) {
  return <SectionTabs label="Events and achievements sections" tabs={links} />;
}
