"use client";

import { SectionTabs } from "@/components/shared/section-tabs";

const LINKS = [
  { href: "/academics", label: "Overview", exact: true },
  { href: "/academics/marks", label: "Marks" },
  { href: "/academics/examinations", label: "Examinations & results" },
  { href: "/academics/structure", label: "Grading & allocations" },
];

export function AcademicsNav() {
  return <SectionTabs label="Academic records sections" tabs={LINKS} />;
}
