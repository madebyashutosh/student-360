import { Briefcase, CalendarDays, Handshake } from "lucide-react";
import { StatusBadge } from "@/components/shared/status-badge";
import { UserAvatar } from "@/components/shared/user-avatar";
import type { Actor } from "@/lib/permissions/types";
import { formatDate } from "@/lib/utils";
import { EVENT_CATEGORY_LABELS, PARTICIPATION_ROLE_LABELS } from "@/modules/events/shared";
import { FOLLOW_UP_STATE_LABELS, MEETING_TYPE_LABELS, PRIORITY_LABELS } from "@/modules/mentoring/shared";
import { PLACEMENT_STATUS_BADGE, PLACEMENT_STATUS_LABELS, VERIFICATION_LABELS } from "@/modules/placements/shared";
import { loadEvents, loadMentoring, loadPlacements } from "./loaders";
import { Figure, Quiet, Section } from "./section";

const SHOWN = 5;
const tab = (id: string, t: string) => `/students/${id}?tab=${t}`;

/** Native disclosure for the overflow of a list; no script needed. */
function More({ count, children }: { count: number; children: React.ReactNode }) {
  if (count <= 0) return null;
  return (
    <details className="group mt-1">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-md px-1 py-0.5 text-xs font-medium text-informational outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring group-open:hidden [&::-webkit-details-marker]:hidden">Show {count} more</summary>
      {children}
    </details>
  );
}

export async function MentoringSection({ actor, id }: { actor: Actor; id: string }) {
  const m = await loadMentoring(actor, id);
  const href = tab(id, "mentoring");
  if (!m) return <Section id="mentoring" icon={Handshake} title="Mentoring and support" href={href} linkLabel="Open mentoring"><Quiet>Mentoring is not available to you.</Quiet></Section>;
  const follow = m.upcomingFollowUps.slice(0, 4);
  const past = m.assignments.filter((a) => !a.active);
  return (
    <Section id="mentoring" icon={Handshake} title="Mentoring and support" note="Summary only; notes stay in the mentoring record" href={href} linkLabel="Open mentoring">
      <div className="grid gap-x-10 gap-y-6 md:grid-cols-2">
        <div className="space-y-4">
          {m.currentMentor ? (
            <div className="flex items-center gap-3">
              <UserAvatar name={m.currentMentor.name} className="size-12" />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{m.currentMentor.name}</p>
                <p className="text-xs text-muted-foreground">Current mentor since {formatDate(m.currentMentor.since)}</p>
              </div>
              <StatusBadge status="success">Assigned</StatusBadge>
            </div>
          ) : <Quiet>No mentor is currently assigned.</Quiet>}
          <dl className="flex flex-wrap gap-x-8 gap-y-3">
            <Figure label="Sessions" value={m.sessionCount} />
            <Figure label="Open interventions" value={m.openInterventions.length} />
            <Figure label="Pending follow-ups" value={m.upcomingFollowUps.length + m.overdueFollowUps} />
          </dl>
          <p className="text-xs text-muted-foreground">{m.latestSession ? `Last session: ${MEETING_TYPE_LABELS[m.latestSession.meetingType]}, ${formatDate(m.latestSession.meetingDate)}` : "No sessions recorded yet."}</p>
        </div>
        <div className="space-y-4">
          <div>
            <h3 className="mb-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">Follow-ups</h3>
            {follow.length === 0 && m.overdueFollowUps === 0 ? <Quiet>None scheduled.</Quiet> : (
              <ul className="space-y-1 text-sm">
                {m.overdueFollowUps > 0 && <li className="flex items-center justify-between gap-3"><span>{m.overdueFollowUps} overdue</span><StatusBadge status="warning">Overdue</StatusBadge></li>}
                {follow.map((f) => <li key={f.id} className="flex items-center justify-between gap-3"><span>Due {formatDate(f.dueDate)}</span><span className="text-xs text-muted-foreground">{FOLLOW_UP_STATE_LABELS[f.state]}</span></li>)}
              </ul>
            )}
          </div>
          {m.openInterventions.length > 0 && (
            <div>
              <h3 className="mb-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">Open interventions</h3>
              <p className="text-sm text-muted-foreground">{m.openInterventions.length} open{m.openInterventions.some((i) => i.priority === "HIGH") ? ` · ${m.openInterventions.filter((i) => i.priority === "HIGH").length} ${PRIORITY_LABELS.HIGH.toLowerCase()} priority` : ""}. Details are in the mentoring record.</p>
            </div>
          )}
          {past.length > 0 && (
            <div>
              <h3 className="mb-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">Earlier mentors</h3>
              <ul className="space-y-0.5 text-sm text-muted-foreground">{past.slice(0, 3).map((a) => <li key={a.id}>{a.mentor.name} · {formatDate(a.assignedAt)}{a.endedAt ? ` to ${formatDate(a.endedAt)}` : ""}</li>)}</ul>
            </div>
          )}
        </div>
      </div>
    </Section>
  );
}

export async function EventsSection({ actor, id }: { actor: Actor; id: string }) {
  const events = await loadEvents(actor, id);
  const href = tab(id, "events");
  if (!events) return <Section id="events" icon={CalendarDays} title="Events and participation" href={href} linkLabel="Open events"><Quiet>Events are not available to you.</Quiet></Section>;
  const joined = events.participations.filter((p) => p.verificationStatus === "APPROVED");
  const row = (p: (typeof joined)[number]) => (
    <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 py-1.5 text-sm">
      <span className="min-w-0 truncate"><span className="font-medium">{p.event.name}</span> <span className="text-xs text-muted-foreground">· {EVENT_CATEGORY_LABELS[p.event.category]} · {PARTICIPATION_ROLE_LABELS[p.role]}{p.position || p.result ? ` · ${p.position ?? p.result}` : ""}</span></span>
      <time dateTime={p.participationDate.toISOString()} className="text-xs text-muted-foreground tabular-nums">{formatDate(p.participationDate)}</time>
    </li>
  );
  return (
    <Section id="events" icon={CalendarDays} title="Events and participation" note="Verified participation, newest first" href={href} linkLabel="Open events">
      {joined.length === 0 ? <Quiet>No verified participation has been recorded yet.</Quiet> : (
        <>
          <dl className="mb-3 flex flex-wrap gap-x-8 gap-y-3">
            <Figure label="Events" value={joined.length} />
            <Figure label="Competitions" value={events.summary.hackathonsAndCompetitions} />
            <Figure label="Representing the institution" value={joined.filter((p) => p.role === "REPRESENTATIVE").length} />
          </dl>
          <ul className="divide-y border-t">{joined.slice(0, SHOWN).map(row)}</ul>
          <More count={joined.length - SHOWN}><ul className="divide-y">{joined.slice(SHOWN).map(row)}</ul></More>
        </>
      )}
    </Section>
  );
}

export async function PlacementSection({ actor, id }: { actor: Actor; id: string }) {
  const view = await loadPlacements(actor, id);
  const href = tab(id, "placement");
  if (!view) return <Section id="placement" icon={Briefcase} title="Placement and career" href={href} linkLabel="Open placement"><Quiet>Placement records are not available to you.</Quiet></Section>;
  const records = view.records.filter((r) => r.verificationStatus !== "REJECTED");
  return (
    <Section id="placement" icon={Briefcase} title="Placement and career" note="Compensation is never shown here" href={href} linkLabel="Open placement">
      {records.length === 0 ? <Quiet>No placement records have been added yet.</Quiet> : (
        <>
          <dl className="mb-3 flex flex-wrap gap-x-8 gap-y-3">
            <Figure label="Offers" value={records.length} />
            <Figure label="Accepted" value={records.filter((r) => r.status === "ACCEPTED" || r.status === "JOINED").length} />
            <Figure label="Joined" value={records.filter((r) => r.status === "JOINED").length} />
          </dl>
          <ul className="divide-y border-t">
            {records.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{r.companyName}</p>
                  <p className="truncate text-xs text-muted-foreground">{r.designation} · Offer {r.offerYear}{r.joiningYear ? ` · Joining ${r.joiningYear}` : ""}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <StatusBadge status={PLACEMENT_STATUS_BADGE[r.status]}>{PLACEMENT_STATUS_LABELS[r.status]}</StatusBadge>
                  {r.verificationStatus !== "VERIFIED" && <StatusBadge status="pending">{VERIFICATION_LABELS[r.verificationStatus]}</StatusBadge>}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </Section>
  );
}
