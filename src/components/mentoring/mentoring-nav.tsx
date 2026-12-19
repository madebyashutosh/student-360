"use client";

import { SectionTabs } from "@/components/shared/section-tabs";

export interface MentoringNavLink {
  href: string;
  label: string;
  exact?: boolean;
}

export function MentoringNav({ links }: { links: MentoringNavLink[] }) {
  return <SectionTabs label="Mentoring sections" tabs={links} />;
}
