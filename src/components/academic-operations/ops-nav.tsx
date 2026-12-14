"use client";

import { SectionTabs } from "@/components/shared/section-tabs";

export interface OpsNavLink {
  href: string;
  label: string;
  exact?: boolean;
}

export function OpsNav({ links }: { links: OpsNavLink[] }) {
  return <SectionTabs label="Lecture Planning sections" tabs={links} hideOn={["/academic-operations/calendar"]} />;
}
