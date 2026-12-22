import type { AchievementView } from "@/modules/events";
import { ACHIEVEMENT_CATEGORY_LABELS, ACHIEVEMENT_LEVEL_LABELS } from "@/modules/events/shared";
import type { RecognitionView } from "@/modules/recognition/shared";

/** Icon keys resolved on the client; the palette index picks one of the shared `--chart-N` tokens. */
export type HighlightIcon = "academic" | "hackathon" | "technical" | "sports" | "cultural" | "leadership" | "award" | "contribution" | "certification" | "other" | "recognition" | "innovation" | "service" | "representation" | "discipline";

export interface Highlight {
  id: string;
  kind: "achievement" | "recognition";
  icon: HighlightIcon;
  /** Index of a `--chart-N` token. */
  accent: number;
  title: string;
  category: string;
  /** Short line under the title: level for achievements, badge name for recognitions. */
  subtitle: string | null;
  /** ISO date (yyyy-mm-dd) of the achievement or recognition. */
  date: string;
  period: string | null;
  /** Who awarded or organised it, when the record says so. */
  issuer: string | null;
  verification: string;
  details: { label: string; value: string }[];
  note: string | null;
  href: string;
}

const CATEGORY_STYLE: Record<AchievementView["category"], { icon: HighlightIcon; accent: number }> = {
  ACADEMIC: { icon: "academic", accent: 3 },
  HACKATHON: { icon: "hackathon", accent: 6 },
  TECHNICAL: { icon: "technical", accent: 6 },
  SPORTS: { icon: "sports", accent: 5 },
  CULTURAL: { icon: "cultural", accent: 5 },
  LEADERSHIP: { icon: "leadership", accent: 7 },
  INSTITUTIONAL_AWARD: { icon: "award", accent: 4 },
  CONTRIBUTION: { icon: "contribution", accent: 7 },
  CERTIFICATION: { icon: "certification", accent: 9 },
  OTHER: { icon: "other", accent: 9 },
};

/**
 * Recognition categories are administrator-configured, so the icon is chosen from the category's own name. Anything
 * that matches nothing gets the plain medal; no category is assumed to exist.
 */
const RECOGNITION_STYLES: { match: RegExp; icon: HighlightIcon; accent: number }[] = [
  { match: /academic|scholar/i, icon: "academic", accent: 3 },
  { match: /leader|initiative/i, icon: "leadership", accent: 7 },
  { match: /innovat|outstanding|contribut/i, icon: "innovation", accent: 5 },
  { match: /sport|cultur/i, icon: "sports", accent: 6 },
  { match: /volunt|social|service/i, icon: "service", accent: 2 },
  { match: /represent/i, icon: "representation", accent: 9 },
  { match: /disciplin|punctual/i, icon: "discipline", accent: 4 },
];
const recognitionStyle = (name: string): { icon: HighlightIcon; accent: number } => {
  const hit = RECOGNITION_STYLES.find((s) => s.match.test(name));
  return { icon: hit?.icon ?? "recognition", accent: hit?.accent ?? 4 };
};

const iso = (d: Date) => d.toISOString().slice(0, 10);
const row = (label: string, value: string | null | undefined) => (value ? [{ label, value }] : []);

/**
 * Only approved achievements and active recognitions become badges. Nothing else is read: no pending, rejected or
 * withdrawn record, no reviewer remarks, no team member names, and nothing from conduct, which is a separate module.
 */
export function buildHighlights(achievements: AchievementView[], recognitions: RecognitionView[]): Highlight[] {
  const fromAchievements = achievements
    .filter((a) => a.status === "APPROVED")
    .map((a): Highlight => ({
      id: `a-${a.id}`,
      kind: "achievement",
      ...CATEGORY_STYLE[a.category],
      title: a.title,
      category: ACHIEVEMENT_CATEGORY_LABELS[a.category],
      subtitle: ACHIEVEMENT_LEVEL_LABELS[a.level],
      date: iso(a.achievementDate),
      period: a.academicYear,
      issuer: a.organizer ?? a.eventName,
      verification: "Verified achievement",
      details: [
        ...row("Level", ACHIEVEMENT_LEVEL_LABELS[a.level]),
        ...row("Position", a.position),
        ...row("Event", a.eventName),
        ...row("Organizer", a.organizer),
        ...row("Academic year", a.academicYear),
        ...(a.isTeam ? [{ label: "Entry", value: "Team" }] : []),
        ...row("Award details", a.awardDetails),
      ],
      note: a.description,
      href: `/events/achievements/${a.id}`,
    }));
  const fromRecognitions = recognitions
    .filter((r) => r.status === "ACTIVE")
    .map((r): Highlight => ({
      id: `r-${r.id}`,
      kind: "recognition",
      ...recognitionStyle(r.category.name),
      title: r.title,
      category: r.category.name,
      subtitle: r.badge?.name ?? null,
      date: iso(r.recognitionDate),
      period: null,
      issuer: r.issuingAuthority ?? r.issuingDepartment?.name ?? null,
      verification: "Institution-issued",
      details: [...row("Badge", r.badge?.name), ...row("Issued by", r.issuingAuthority ?? r.issuingDepartment?.name)],
      note: r.remarks,
      href: `/recognition/records/${r.id}`,
    }));
  return [...fromAchievements, ...fromRecognitions].sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}
