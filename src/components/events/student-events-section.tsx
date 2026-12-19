import Link from "next/link";
import { Award, ShieldAlert, Trophy } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { UrlFilters } from "@/components/shared/url-filters";
import { Button } from "@/components/ui/button";
import { AppError } from "@/lib/errors/app-error";
import { formatDate } from "@/lib/utils";
import type { Actor } from "@/lib/permissions/types";
import {
  ACHIEVEMENT_CATEGORIES,
  ACHIEVEMENT_CATEGORY_LABELS,
  ACHIEVEMENT_LEVELS,
  ACHIEVEMENT_LEVEL_LABELS,
  EVENT_CATEGORIES,
  EVENT_CATEGORY_LABELS,
  VERIFICATION_STATUSES,
  VERIFICATION_STATUS_LABELS,
  getStudentEvents,
  studentEventsFilterSchema,
} from "@/modules/events";
import { AchievementDialog } from "./achievement-form";
import { Panel, StatGrid, VerificationBadge } from "./events-ui";
import { AddParticipantsDialog } from "./participation-dialog";

/**
 * Profile tab. The service authorizes against this student and returns only approved records; staff who may verify or
 * record additionally get the pending count and a status filter.
 */
export async function StudentEventsSection({ actor, studentId, studentName, institutionalId, filters }: { actor: Actor; studentId: string; studentName: string; institutionalId: string | null; filters: Record<string, string | undefined> }) {
  const parsed = studentEventsFilterSchema.safeParse(filters);
  const filter = parsed.success ? parsed.data : {};
  const view = await getStudentEvents(actor, studentId, filter).catch((err: unknown) => {
    if (err instanceof AppError && err.status === 403) return null;
    throw err;
  });
  if (!view) {
    return <EmptyState icon={ShieldAlert} title="Events and achievements are not available to you" description="You can see this student's profile, but their participation and achievements are restricted to authorized staff." />;
  }
  const s = view.summary;
  const student = { id: studentId, name: studentName, institutionalId };
  const showStatus = view.seesUnverified;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">{showStatus ? "Approved records by default. Choose a status to review unverified records." : "Only verified records are shown."}</p>
        {view.canRecord && (
          <div className="flex flex-wrap gap-2">
            <AchievementDialog mode="create" staff student={student} />
            <AddParticipantsDialog student={student} trigger={<Button variant="outline">Add participation</Button>} />
          </div>
        )}
      </div>
      <StatGrid
        stats={[
          { label: "Total achievements", value: s.totalAchievements, hint: "Approved" },
          { label: "Events participated in", value: s.eventsParticipated },
          { label: "Awards and recognitions", value: s.awardsAndRecognitions },
          { label: "Hackathons and competitions", value: s.hackathonsAndCompetitions },
          { label: "Certificates", value: s.certificates, hint: "On approved records" },
          { label: "Approved records", value: s.approvedRecords, hint: "Achievements and participation" },
          ...(s.pendingVerification !== null ? [{ label: "Pending verification", value: s.pendingVerification, hint: "Visible to reviewers" }] : []),
        ]}
      />
      <UrlFilters
        searchLabel={null}
        filters={[
          { key: "academicYear", label: "Academic year", all: "All academic years", options: view.academicYears.map((y) => ({ value: y, label: y })), width: "w-44" },
          { key: "category", label: "Achievement category", all: "All achievement categories", options: ACHIEVEMENT_CATEGORIES.map((c) => ({ value: c, label: ACHIEVEMENT_CATEGORY_LABELS[c] })), width: "w-56" },
          { key: "eventCategory", label: "Event category", all: "All event categories", options: EVENT_CATEGORIES.map((c) => ({ value: c, label: EVENT_CATEGORY_LABELS[c] })), width: "w-52" },
          { key: "level", label: "Level", all: "All levels", options: ACHIEVEMENT_LEVELS.map((l) => ({ value: l, label: ACHIEVEMENT_LEVEL_LABELS[l] })), width: "w-40" },
          ...(showStatus ? [{ key: "status", label: "Verification status", all: "Approved only", options: VERIFICATION_STATUSES.map((v) => ({ value: v, label: VERIFICATION_STATUS_LABELS[v] })), width: "w-48" }] : []),
        ]}
      />
      <Panel title="Participation and achievement timeline">
        {view.timeline.length === 0 ? (
          <div className="p-4"><EmptyState icon={Trophy} title="Nothing to show" description="Verified achievements and event participation appear here, newest first." /></div>
        ) : (
          <ol className="p-4">
            {view.timeline.map((e) => (
              <li key={e.id} className="relative flex gap-3 pb-5 last:pb-0">
                <span aria-hidden className="absolute top-7 bottom-0 left-3.5 w-px bg-border" />
                <span className="z-10 flex size-7 shrink-0 items-center justify-center rounded-md border bg-card text-muted-foreground">{e.kind === "ACHIEVEMENT" ? <Award className="size-3.5" /> : <Trophy className="size-3.5" />}</span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">
                    {e.href ? <Link href={e.href} className="hover:underline focus-visible:ring-2 focus-visible:ring-ring">{e.title}</Link> : e.title}
                    {e.status !== "APPROVED" && <VerificationBadge status={e.status} />}
                  </p>
                  {e.detail && <p className="text-sm text-muted-foreground">{e.detail}</p>}
                  <p className="text-xs text-muted-foreground"><time dateTime={e.at.toISOString()}>{formatDate(e.at)}</time> · {e.category}{e.level ? ` · ${ACHIEVEMENT_LEVEL_LABELS[e.level]}` : ""}</p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </Panel>
    </div>
  );
}
