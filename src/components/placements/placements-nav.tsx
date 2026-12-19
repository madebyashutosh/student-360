"use client";

import { SectionTabs } from "@/components/shared/section-tabs";

export interface PlacementsNavLink {
  href: string;
  label: string;
  exact?: boolean;
  count?: number;
}

export function PlacementsNav({ links }: { links: PlacementsNavLink[] }) {
  return <SectionTabs label="Placement Records sections" tabs={links} />;
}
