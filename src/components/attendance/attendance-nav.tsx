"use client";

import { SectionTabs } from "@/components/shared/section-tabs";

export interface AttendanceNavLink {
  href: string;
  label: string;
  exact?: boolean;
}

export function AttendanceNav({ links }: { links: AttendanceNavLink[] }) {
  return <SectionTabs label="Attendance sections" tabs={links} />;
}
