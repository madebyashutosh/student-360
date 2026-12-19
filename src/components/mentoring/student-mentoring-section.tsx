import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AppError } from "@/lib/errors/app-error";
import { formatDate } from "@/lib/utils";
import type { Actor } from "@/lib/permissions/types";
import { CATEGORY_LABELS, MEETING_TYPE_LABELS, getStudentMentoring, holdsPermission } from "@/modules/mentoring";
import { AddFollowUpDialog } from "./follow-up-dialogs";
import { InterventionDialog } from "./intervention-dialogs";
import { MentorAssignDialog } from "./mentor-assign-dialog";
import { FollowUpBadge, InterventionStatusBadge, MentoringTimeline, Panel, PriorityBadge } from "./mentoring-ui";
import { SessionDialog } from "./session-dialog";

/**
 * Profile tab. The service authorizes against this student and decides what the viewer may read; the notes
 * shown here are general-level only. Confidential notes are opened from the individual record.
 */
export async function StudentMentoringSection({ actor, studentId, studentName, institutionalId }: { actor: Actor; studentId: string; studentName: string; institutionalId: string | null }) {
  const view = await getStudentMentoring(actor, studentId).catch((err: unknown) => {
    if (err instanceof AppError && err.status === 403) return null;
    throw err;
  });
  if (!view) {
    return <EmptyState icon={ShieldAlert} title="Mentoring information is not available to you" description="You can see this student's profile, but mentoring records are restricted to the student's mentor and authorized staff." />;
  }
  const student = { id: studentId, name: studentName, institutionalId };
  const confidential = holdsPermission(actor, "mentoring:confidential") && view.confidentialVisible;

  const stats = [
    { label: "Current mentor", value: view.currentMentor?.name ?? "Not assigned", hint: view.currentMentor ? `Since ${formatDate(view.currentMentor.since)}` : "No active mentor" },
    { label: "Mentoring sessions", value: String(view.sessionCount), hint: view.latestSession ? `Latest ${formatDate(view.latestSession.meetingDate)} · ${MEETING_TYPE_LABELS[view.latestSession.meetingType]}` : "None recorded" },
    { label: "Open interventions", value: String(view.openInterventions.length), hint: view.openInterventions.some((i) => i.priority === "HIGH") ? "Includes high priority" : "Active support" },
    { label: "Upcoming follow-ups", value: String(view.upcomingFollowUps.length), hint: view.overdueFollowUps ? `${view.overdueFollowUps} overdue` : "None overdue" },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">Visible only to authorized staff. Confidential notes are never shown on the general profile.</p>
        <div className="flex flex-wrap gap-2">
          {view.canAssign && <MentorAssignDialog studentId={studentId} studentName={studentName} currentMentor={view.currentMentor} />}
          {view.canWrite && <SessionDialog student={student} canConfidential={confidential} />}
          {view.canWrite && <InterventionDialog student={student} canConfidential={confidential} />}
          {view.canWrite && <AddFollowUpDialog student={student} />}
        </div>
      </div>
      <dl className="grid grid-cols-2 divide-x divide-y rounded-lg border bg-card lg:grid-cols-4 lg:divide-y-0 [&>div]:min-w-0">
        {stats.map((s) => (
          <div key={s.label} className="px-4 py-3">
            <dt className="text-xs text-muted-foreground">{s.label}</dt>
            <dd className="truncate text-lg font-semibold">{s.value}</dd>
            <p className="truncate text-xs text-muted-foreground">{s.hint}</p>
          </div>
        ))}
      </dl>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Open support interventions">
          {view.openInterventions.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No open interventions.</p> : (
            <ul className="divide-y">
              {view.openInterventions.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="min-w-0"><Link href={`/mentoring/interventions/${i.id}`} className="block truncate text-sm font-medium hover:underline">{i.reason}</Link><p className="truncate text-xs text-muted-foreground">{CATEGORY_LABELS[i.category]} · {i.responsible.name}</p></div>
                  <div className="flex shrink-0 gap-1"><PriorityBadge priority={i.priority} /><InterventionStatusBadge status={i.status} /></div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Upcoming follow-ups">
          {view.upcomingFollowUps.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No pending follow-ups.</p> : (
            <ul className="divide-y">
              {view.upcomingFollowUps.map((f) => (
                <li key={f.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="min-w-0"><p className="truncate text-sm">{f.note}</p><p className="text-xs text-muted-foreground">Due {formatDate(f.dueDate)} · {f.assignedTo.name}</p></div>
                  <FollowUpBadge state={f.state} />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <Panel title="Mentoring sessions">
        {view.sessions.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No mentoring sessions have been recorded.</p> : (
          <Table>
            <TableHeader><TableRow><TableHead>Date</TableHead><TableHead className="hidden sm:table-cell">Type</TableHead><TableHead>Summary</TableHead><TableHead className="hidden md:table-cell">Mentor</TableHead></TableRow></TableHeader>
            <TableBody>
              {view.sessions.slice(0, 10).map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="whitespace-nowrap"><Link href={`/mentoring/records/${s.id}`} className="font-medium hover:underline">{formatDate(s.meetingDate)}</Link></TableCell>
                  <TableCell className="hidden sm:table-cell">{MEETING_TYPE_LABELS[s.meetingType]}</TableCell>
                  <TableCell className="max-w-72 truncate text-muted-foreground">{s.summary}</TableCell>
                  <TableCell className="hidden md:table-cell">{s.mentor.name}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Mentor assignment history">
          {view.assignments.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No mentor has been assigned yet.</p> : (
            <Table>
              <TableHeader><TableRow><TableHead>Mentor</TableHead><TableHead>From</TableHead><TableHead>To</TableHead></TableRow></TableHeader>
              <TableBody>
                {view.assignments.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell>{a.mentor.name}{(a.endReason ?? a.reason) && <span className="block max-w-48 truncate text-xs text-muted-foreground">{a.endReason ?? a.reason}</span>}</TableCell>
                    <TableCell className="whitespace-nowrap">{formatDate(a.assignedAt)}</TableCell>
                    <TableCell className="whitespace-nowrap">{a.endedAt ? formatDate(a.endedAt) : <span className="text-success">Current</span>}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Panel>
        <Panel title="Mentoring activity timeline">
          <div className="p-4">{view.timeline.length === 0 ? <p className="text-sm text-muted-foreground">Nothing has happened yet.</p> : <MentoringTimeline items={view.timeline.slice(0, 30)} />}</div>
        </Panel>
      </div>
    </div>
  );
}
