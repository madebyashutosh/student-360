import { Award, Briefcase, Check, Handshake } from "lucide-react";
import { StatusBadge } from "@/components/shared/status-badge";
import { UserAvatar } from "@/components/shared/user-avatar";
import type { Actor } from "@/lib/permissions/types";
import { cn, formatDate } from "@/lib/utils";
import { EVENT_CATEGORY_LABELS } from "@/modules/events/shared";
import { FOLLOW_UP_STATE_LABELS, MEETING_TYPE_LABELS, STATUS_LABELS as INTERVENTION_STATUS_LABELS } from "@/modules/mentoring/shared";
import { PLACEMENT_STATUS_BADGE, PLACEMENT_STATUS_LABELS, VERIFICATION_LABELS } from "@/modules/placements/shared";
import { buildHighlights } from "../highlights/highlights";
import { HighlightsGrid } from "../highlights/highlights-grid";
import { loadEvents, loadMentoring, loadPlacements, loadRecognition } from "./loaders";

const H = "mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase";
function Heading({ icon: Icon, children }: { icon: typeof Award; children: React.ReactNode }) {
  return <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold tracking-tight"><Icon className="size-[1.125rem] text-muted-foreground" aria-hidden />{children}</h2>;
}

/** Counts per label as proportional bars. Only labels that occur are drawn. */
function Distribution({ rows, label }: { rows: { key: string; label: string; count: number }[]; label: string }) {
  const max = Math.max(...rows.map((r) => r.count));
  return (
    <ul aria-label={label} className="space-y-1.5">
      {rows.map((r) => (
        <li key={r.key} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_1.5rem] items-center gap-x-3 text-xs">
          <span className="truncate text-muted-foreground">{r.label}</span>
          <span className="relative block h-1.5 rounded-sm bg-muted"><span className="ops-grow absolute inset-y-0 left-0 rounded-sm bg-informational/70" style={{ width: `${(r.count / max) * 100}%` }} /></span>
          <span className="text-right font-medium tabular-nums">{r.count}</span>
        </li>
      ))}
    </ul>
  );
}

/** Mentor, activity and open-support status at a glance. No notes or intervention text; the record follows below. */
export async function MentoringGlance({ actor, id }: { actor: Actor; id: string }) {
  const m = await loadMentoring(actor, id);
  if (!m) return null;
  const byStatus = Object.entries(Object.groupBy(m.openInterventions, (i) => i.status)).map(([key, list]) => ({ key, label: INTERVENTION_STATUS_LABELS[key as keyof typeof INTERVENTION_STATUS_LABELS], count: list?.length ?? 0 }));
  const states = Object.entries(Object.groupBy(m.upcomingFollowUps, (f) => f.state)).map(([key, list]) => ({ key, label: FOLLOW_UP_STATE_LABELS[key as keyof typeof FOLLOW_UP_STATE_LABELS], count: list?.length ?? 0 }));
  if (m.overdueFollowUps > 0) states.unshift({ key: "OVERDUE", label: FOLLOW_UP_STATE_LABELS.OVERDUE, count: m.overdueFollowUps });
  return (
    <section aria-label="Mentor and open support" className="ops-rise space-y-5 border-b pb-6">
      <Heading icon={Handshake}>Mentor and open support</Heading>
      <div className="grid gap-x-10 gap-y-6 md:grid-cols-2">
        <div className="space-y-4">
          {m.currentMentor ? (
            <div className="flex items-center gap-3">
              <UserAvatar name={m.currentMentor.name} className="size-14" />
              <div className="min-w-0">
                <p className="truncate font-semibold">{m.currentMentor.name}</p>
                <p className="text-xs text-muted-foreground">Mentor since {formatDate(m.currentMentor.since)}</p>
              </div>
              <StatusBadge status="success">Assigned</StatusBadge>
            </div>
          ) : <p className="text-sm text-muted-foreground">No mentor is currently assigned.</p>}
          <p className="text-xs text-muted-foreground">{m.latestSession ? `Last session: ${MEETING_TYPE_LABELS[m.latestSession.meetingType]}, ${formatDate(m.latestSession.meetingDate)}` : "No sessions recorded yet."}</p>
        </div>
        <div className="space-y-5">
          {byStatus.length > 0 && <div><p className={H}>Open interventions by status</p><Distribution rows={byStatus} label="Open interventions by status" /></div>}
          {states.length > 0 && <div><p className={H}>Follow-ups</p><Distribution rows={states} label="Follow-ups by state" /></div>}
          {byStatus.length === 0 && states.length === 0 && <p className="text-sm text-muted-foreground">No open interventions or pending follow-ups.</p>}
        </div>
      </div>
    </section>
  );
}

/** Badge collection, participation categories and the participation timeline. Absent parts simply do not appear. */
export async function EngagementVisuals({ actor, id }: { actor: Actor; id: string }) {
  const [events, recognition] = await Promise.all([loadEvents(actor, id), loadRecognition(actor, id)]);
  const highlights = buildHighlights(events?.achievements ?? [], recognition?.records ?? []);
  const joined = events?.participations.filter((p) => p.verificationStatus === "APPROVED") ?? [];
  const categories = Object.entries(Object.groupBy(joined, (p) => p.event.category)).map(([key, list]) => ({ key, label: EVENT_CATEGORY_LABELS[key as keyof typeof EVENT_CATEGORY_LABELS], count: list?.length ?? 0 })).sort((a, b) => b.count - a.count);
  if (highlights.length === 0 && joined.length === 0) return null;
  return (
    <div className="ops-rise space-y-6 border-b pb-6">
      {highlights.length > 0 && (
        <section aria-label="Achievements and recognition">
          <Heading icon={Award}>Achievements and recognition</Heading>
          <HighlightsGrid highlights={highlights} />
        </section>
      )}
      {categories.length > 0 && (
        <section aria-label="Participation by category" className="max-w-xl"><p className={H}>Participation by category</p><Distribution rows={categories} label="Verified participation by event category" /></section>
      )}
    </div>
  );
}

const STAGES = ["OFFERED", "ACCEPTED", "JOINED"] as const;

/** One stage track per offer: Offered, Accepted, Joined. Declined and withdrawn offers show as such, not as progress. */
export async function CareerJourney({ actor, id }: { actor: Actor; id: string }) {
  const view = await loadPlacements(actor, id);
  const records = view?.records.filter((r) => r.verificationStatus !== "REJECTED") ?? [];
  if (records.length === 0) return null;
  return (
    <section aria-label="Placement journey" className="ops-rise border-b pb-6">
      <Heading icon={Briefcase}>Placement journey</Heading>
      <ul className="divide-y">
        {records.map((r) => {
          const stage = STAGES.indexOf(r.status as (typeof STAGES)[number]);
          return (
            <li key={r.id} className="grid gap-x-8 gap-y-3 py-3 first:pt-0 md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] md:items-center">
              <div className="min-w-0">
                <p className="truncate font-semibold">{r.companyName}</p>
                <p className="truncate text-xs text-muted-foreground">{r.designation} · Offer {r.offerYear}{r.joiningYear ? ` · Joining ${r.joiningYear}` : ""}</p>
                {r.verificationStatus !== "VERIFIED" && <div className="mt-1"><StatusBadge status="pending">{VERIFICATION_LABELS[r.verificationStatus]}</StatusBadge></div>}
              </div>
              {stage >= 0 ? (
                <ol aria-label={`Progress: ${PLACEMENT_STATUS_LABELS[r.status]}`} className="flex items-start">
                  {["Offered", "Accepted", "Joined"].map((label, i) => (
                    <li key={label} aria-current={i === stage ? "step" : undefined} className="flex flex-1 items-start last:flex-none">
                      <span className="flex flex-col items-start gap-1">
                        <span className={cn("flex size-5 items-center justify-center rounded-md border", i <= stage ? "border-success/60 bg-success/15 text-success" : "border-dashed text-muted-foreground")}>{i <= stage && <Check className="size-3" aria-hidden />}</span>
                        <span className={cn("text-[11px]", i <= stage ? "font-medium" : "text-muted-foreground")}>{label}</span>
                      </span>
                      {i < 2 && <span aria-hidden className={cn("mx-1.5 mt-2.5 h-px flex-1", i < stage ? "bg-success/60" : "bg-border")} />}
                    </li>
                  ))}
                </ol>
              ) : <div><StatusBadge status={PLACEMENT_STATUS_BADGE[r.status]}>{PLACEMENT_STATUS_LABELS[r.status]}</StatusBadge></div>}
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs text-muted-foreground">Compensation is shown only to authorised placement staff, in the records below.</p>
    </section>
  );
}
