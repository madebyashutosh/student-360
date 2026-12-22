import { Award, Route } from "lucide-react";
import type { Highlight } from "../highlights/highlights";
import Link from "next/link";
import { Suspense } from "react";
import type { Actor } from "@/lib/permissions/types";
import { HighlightsGrid } from "../highlights/highlights-grid";
import { buildHighlights } from "../highlights/highlights";
import { AcademicSection } from "./academic-section";
import { EventsSection, MentoringSection, PlacementSection } from "./activity-sections";
import { AttendanceSection } from "./attendance-section";
import { buildJourney } from "./journey";
import { JourneyTimeline } from "./journey-timeline";
import { loadAcademic, loadEvents, loadMentoring, loadPlacements, loadRecognition } from "./loaders";
import { Section, Skeleton } from "./section";

export interface DossierStudent {
  id: string;
  admissionDate: Date | null;
  admissionYear: number | null;
}

async function Journey({ actor, student }: { actor: Actor; student: DossierStudent }) {
  const [academic, events, recognition, placements, mentoring] = await Promise.all([loadAcademic(actor, student.id), loadEvents(actor, student.id), loadRecognition(actor, student.id), loadPlacements(actor, student.id), loadMentoring(actor, student.id)]);
  const items = buildJourney({
    admissionDate: student.admissionDate,
    admissionYear: student.admissionYear,
    semesters: academic?.semesters ?? [],
    achievements: events?.achievements ?? [],
    recognitions: recognition?.records ?? [],
    participations: events?.participations ?? [],
    placements: placements?.records ?? [],
    mentorAssignments: mentoring?.assignments.map((a) => ({ id: a.id, assignedAt: a.assignedAt, mentorName: a.mentor.name })),
  });
  return <JourneyTimeline items={items} />;
}

const fallback = <Skeleton className="h-40" />;

const RAIL: { id: string; label: string; module?: string; always?: boolean }[] = [
  { id: "achievements", label: "Achievements" },
  { id: "academic", label: "Academic", module: "academics" },
  { id: "attendance", label: "Attendance", module: "attendance" },
  { id: "mentoring", label: "Mentoring", module: "mentoring" },
  { id: "events", label: "Events", module: "events" },
  { id: "placement", label: "Placement", module: "placements" },
  { id: "journey", label: "Journey", always: true },
  ];

/**
 * The student dossier: one continuous record in a fixed order, from who the student is to the full journey. Chapters
 * for modules the viewer cannot open are absent; each one loads through its own permission-aware service.
 */
export async function StudentDossier({ actor, student, modules }: { actor: Actor; student: DossierStudent; modules: ReadonlySet<string> }) {
  const has = (k: string) => modules.has(k);
  const [events, recognition] = await Promise.all([loadEvents(actor, student.id), loadRecognition(actor, student.id)]);
  const highlights: Highlight[] = buildHighlights(events?.achievements ?? [], recognition?.records ?? []);
  const rail = RAIL.filter((r) => r.always || (r.id === "achievements" ? highlights.length > 0 : r.module && has(r.module)));
  return (
    <div className="xl:grid xl:grid-cols-[9.5rem_minmax(0,1fr)] xl:gap-10">
      <nav aria-label="On this page" className="hidden xl:block">
        <ul className="sticky top-20 space-y-0.5 border-l text-sm">
          {rail.map((r) => <li key={r.id}><a href={`#${r.id}`} className="-ml-px block border-l border-transparent py-1 pl-3 text-muted-foreground outline-none transition-colors hover:border-foreground/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none">{r.label}</a></li>)}
        </ul>
      </nav>
      <div className="min-w-0 space-y-8">
        {highlights.length > 0 && (
          <Section id="achievements" icon={Award} title="Achievements and recognition" note="Verified achievements and institution-issued recognition">
            <HighlightsGrid highlights={highlights} />
          </Section>
        )}
        {has("academics") && <Suspense fallback={<Section id="academic" icon={Award} title="Academic profile">{fallback}</Section>}><AcademicSection actor={actor} id={student.id} /></Suspense>}
        {has("attendance") && <Suspense fallback={<Section id="attendance" icon={Award} title="Attendance">{fallback}</Section>}><AttendanceSection actor={actor} id={student.id} /></Suspense>}
        {has("mentoring") && <Suspense fallback={<Section id="mentoring" icon={Award} title="Mentoring and support">{fallback}</Section>}><MentoringSection actor={actor} id={student.id} /></Suspense>}
        {has("events") && <Suspense fallback={<Section id="events" icon={Award} title="Events and participation">{fallback}</Section>}><EventsSection actor={actor} id={student.id} /></Suspense>}
        {has("placements") && <Suspense fallback={<Section id="placement" icon={Award} title="Placement and career">{fallback}</Section>}><PlacementSection actor={actor} id={student.id} /></Suspense>}
        <Section id="journey" icon={Route} title="Institutional journey" note="Dated, verified milestones">
          <Suspense fallback={fallback}><Journey actor={actor} student={student} /></Suspense>
        </Section>
        <p className="border-t pt-6 text-sm text-muted-foreground">Personal and family details, admission, account, verification and references are in the <Link href={`/students/${student.id}?tab=personal`} className="text-informational hover:underline">Personal &amp; Family</Link> and <Link href={`/students/${student.id}?tab=more`} className="text-informational hover:underline">More</Link> tabs.</p>
      </div>
    </div>
  );
}
