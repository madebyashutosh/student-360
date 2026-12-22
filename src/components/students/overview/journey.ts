import type { SemesterBlock } from "@/modules/academics/shared";
import type { AchievementView, ParticipationView } from "@/modules/events";
import { ACHIEVEMENT_CATEGORY_LABELS } from "@/modules/events/shared";
import type { PlacementView } from "@/modules/placements/shared";
import { PLACEMENT_STATUS_LABELS } from "@/modules/placements/shared";
import type { RecognitionView } from "@/modules/recognition/shared";

export type JourneyKind = "admission" | "academic" | "achievement" | "certification" | "recognition" | "event" | "placement" | "mentoring";

export interface JourneyItem {
  id: string;
  kind: JourneyKind;
  /** ISO date; for year-precision items it is 1 January of that year and only the year is shown. */
  at: string;
  precision: "day" | "year";
  title: string;
  detail: string | null;
}

export interface JourneyInput {
  admissionDate: Date | null;
  admissionYear: number | null;
  semesters: SemesterBlock[];
  achievements: AchievementView[];
  recognitions: RecognitionView[];
  participations: ParticipationView[];
  placements: PlacementView[];
  /** Only the date and mentor name; no notes or reasons. */
  mentorAssignments?: { id: string; assignedAt: Date; mentorName: string }[];
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Milestones from real, dated, verified records only. Pending, rejected and withdrawn records are dropped, conduct is
 * never an input, and placement offers carry only their year because that is all the record holds.
 */
export function buildJourney(input: JourneyInput): JourneyItem[] {
  const items: JourneyItem[] = [];

  if (input.admissionDate) items.push({ id: "admission", kind: "admission", at: iso(input.admissionDate), precision: "day", title: "Admitted", detail: input.admissionYear ? `Admission year ${input.admissionYear}` : null });
  else if (input.admissionYear) items.push({ id: "admission", kind: "admission", at: `${input.admissionYear}-01-01`, precision: "year", title: "Admitted", detail: null });

  for (const s of input.semesters) {
    const published = s.results.map((r) => r.publishedAt).filter((d): d is Date => d !== null);
    if (published.length === 0) continue;
    const latest = published.reduce((a, b) => (a > b ? a : b));
    items.push({
      id: `sem-${s.semester}`,
      kind: "academic",
      at: iso(latest),
      precision: "day",
      title: `Semester ${s.semester} results published`,
      detail: [s.sgpa !== null ? `SGPA ${s.sgpa.toFixed(2)}` : null, s.backlogs > 0 ? `${s.backlogs} backlog${s.backlogs === 1 ? "" : "s"}` : null].filter(Boolean).join(" · ") || null,
    });
  }

  for (const a of input.achievements) {
    if (a.status !== "APPROVED") continue;
    items.push({ id: `a-${a.id}`, kind: a.category === "CERTIFICATION" ? "certification" : "achievement", at: iso(a.achievementDate), precision: "day", title: a.title, detail: ACHIEVEMENT_CATEGORY_LABELS[a.category] });
  }

  for (const r of input.recognitions) {
    if (r.status !== "ACTIVE") continue;
    items.push({ id: `r-${r.id}`, kind: "recognition", at: iso(r.recognitionDate), precision: "day", title: r.title, detail: r.category.name });
  }

  for (const p of input.participations) {
    if (p.verificationStatus !== "APPROVED") continue;
    items.push({ id: `p-${p.id}`, kind: "event", at: iso(p.participationDate), precision: "day", title: p.event.name, detail: p.result ?? p.position ?? "Participated" });
  }

  for (const m of input.mentorAssignments ?? []) items.push({ id: `m-${m.id}`, kind: "mentoring", at: iso(m.assignedAt), precision: "day", title: "Mentor assigned", detail: m.mentorName });

  for (const p of input.placements) {
    if (p.verificationStatus !== "VERIFIED" || !["OFFERED", "ACCEPTED", "JOINED"].includes(p.status)) continue;
    items.push({ id: `pl-${p.id}`, kind: "placement", at: `${p.offerYear}-01-01`, precision: "year", title: `Offer from ${p.companyName}`, detail: `${p.designation} · ${PLACEMENT_STATUS_LABELS[p.status]}` });
  }

  return items.sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id));
}
