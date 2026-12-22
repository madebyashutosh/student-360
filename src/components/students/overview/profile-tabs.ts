export type ProfileTabId = "overview" | "personal" | "academics" | "mentoring" | "engagement" | "placement" | "more";

/**
 * Tab ids used before the sections were consolidated. They keep working: each opens the section that now holds its
 * content, so saved links, other modules' links and filter URLs (`?tab=events&academicYear=...`) are unaffected.
 */
const LEGACY: Record<string, ProfileTabId> = {
  contacts: "personal",
  attendance: "academics",
  events: "engagement",
  recognition: "engagement",
  references: "more",
  timeline: "more",
};

export interface ProfileTab {
  id: ProfileTabId;
  label: string;
}

/** Which consolidated tabs a viewer gets, from the modules they can open. */
export function profileTabs(modules: ReadonlySet<string>): ProfileTab[] {
  const has = (k: string) => modules.has(k);
  return [
    { id: "overview", label: "Overview" },
    { id: "personal", label: "Personal & Family" },
    ...(has("academics") || has("attendance") ? [{ id: "academics" as const, label: "Academics" }] : []),
    ...(has("mentoring") ? [{ id: "mentoring" as const, label: "Mentoring & Support" }] : []),
    ...(has("events") || has("recognition-conduct") ? [{ id: "engagement" as const, label: "Engagement & Achievements" }] : []),
    ...(has("placements") ? [{ id: "placement" as const, label: "Career & Placement" }] : []),
    { id: "more", label: "More" },
  ];
}

/** Resolves a requested tab (current or legacy) to one the viewer has; anything else is the overview. */
export function resolveTab(requested: string | undefined, tabs: ProfileTab[]): ProfileTabId {
  const wanted = requested ? (LEGACY[requested] ?? requested) : "overview";
  return tabs.find((t) => t.id === wanted)?.id ?? "overview";
}
