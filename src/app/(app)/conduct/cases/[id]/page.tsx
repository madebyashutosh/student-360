import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CaseStatusBadge, FindingBadge, Panel } from "@/components/conduct/conduct-ui";
import { WorkflowActions } from "@/components/conduct/case-workflow";
import { EvidenceManager } from "@/components/conduct/evidence-manager";
import { PageHeader } from "@/components/shared/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AppError } from "@/lib/errors/app-error";
import { formatDate, formatDateTime } from "@/lib/utils";
import { denyAccess } from "@/modules/access";
import {
  ACTION_LABELS,
  EVENT_LABELS,
  NOTE_LABELS,
  REQUEST_STATUS_LABELS,
  getCase,
  getCaseHistory,
  isDecidedStatus,
  type HistoryEventView,
} from "@/modules/conduct";
import { requireStaffPage } from "../../guards";

export const metadata: Metadata = { title: "Conduct case · Student 360" };

const Row = ({ label, children }: { label: string; children: React.ReactNode }) =>
  children ? <div className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="text-sm whitespace-pre-wrap">{children}</dd></div> : null;

const FIELD_LABELS: Record<string, string> = { categoryId: "Category", title: "Title", description: "Description", incidentDate: "Incident date", document: "Document", kind: "Kind" };
const brief = (v: unknown) => (typeof v === "string" && v.length > 70 ? `${v.slice(0, 70)}…` : String(v ?? "—"));

function describe(e: HistoryEventView): string[] {
  if (!e.details) return [];
  if (e.action === "EDITED") return Object.entries(e.details).map(([k, c]) => `${FIELD_LABELS[k] ?? k}: ${brief((c as { from: unknown }).from)} → ${brief((c as { to: unknown }).to)}`);
  if (e.action === "DECISION_RECORDED") return [`Finding: ${String(e.details.finding)}${e.details.revision ? " (replaces an earlier decision)" : ""}`];
  if (e.action === "RESPONSE_SUBMITTED") return [e.details.late ? "Submitted after the deadline" : "Submitted on time"];
  if (e.action === "RESPONSE_REQUESTED") return [e.details.deadline ? `Deadline ${String(e.details.deadline)}` : "No deadline"];
  return [];
}

function History({ events }: { events: HistoryEventView[] }) {
  return (
    <Panel title="Case history">
      <ol className="space-y-3 p-4">
        {events.map((e) => (
          <li key={e.id} className="text-sm">
            <p className="font-medium">{EVENT_LABELS[e.action]}</p>
            <p className="text-xs text-muted-foreground">{e.actor?.name ?? "Unknown"} · <time dateTime={e.createdAt.toISOString()}>{formatDateTime(e.createdAt)}</time></p>
            {describe(e).map((line) => <p key={line} className="text-xs text-muted-foreground">{line}</p>)}
          </li>
        ))}
      </ol>
    </Panel>
  );
}

export default async function CaseDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const { actor } = await requireStaffPage();
  const { id } = await params;
  const c = await getCase(actor, id).catch((err) => {
    if (err instanceof AppError && err.status === 404) return null;
    if (err instanceof AppError && err.status === 403) return denyAccess();
    throw err;
  });
  if (!c) notFound();
  const full = c.level === "FULL";
  const history = full ? await getCaseHistory(actor, id).catch(() => null) : null;
  const current = c.decisions.find((d) => d.current);
  const decided = isDecidedStatus(c.status) || (c.status === "CLOSED" && !!current);
  const evidence = c.documents.filter((d) => d.kind === "EVIDENCE" && !d.removedAt).map((d) => ({ id: d.id, fileName: d.fileName }));

  return (
    <>
      <PageHeader
        title={c.title}
        description={`${c.caseNumber} · ${c.student.name}${c.student.institutionalId ? ` · ${c.student.institutionalId}` : ""}`}
        breadcrumbs={[{ label: "Conduct Records", href: "/conduct/cases" }, { label: "Cases", href: "/conduct/cases" }, { label: c.caseNumber }]}
      />
      {!current ? (
        <Alert variant="info"><AlertTitle>Reported incident — an allegation, not a finding</AlertTitle><AlertDescription>No decision has been recorded. Nothing in this report has been established.</AlertDescription></Alert>
      ) : (
        <Alert variant={current.finding === "CONFIRMED" ? "warning" : "info"}><AlertTitle>Recorded finding: {current.finding === "CONFIRMED" ? "Confirmed" : current.finding === "NOT_SUBSTANTIATED" ? "Not substantiated" : "Inconclusive"}</AlertTitle><AlertDescription>Recorded by {current.decidedBy?.name ?? "an authorized reviewer"} on {formatDate(current.decidedAt)}{current.communicatedAt ? `; communicated to the student on ${formatDate(current.communicatedAt)}.` : "; not yet communicated to the student."}</AlertDescription></Alert>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {full && (
            <Panel title="Actions">
              <WorkflowActions
                caseId={c.id}
                status={c.status}
                permissions={c.permissions}
                reviewerId={c.reviewer?.id ?? null}
                hasRequests={c.requests.length > 0}
                communicated={!!current?.communicatedAt}
                evidence={evidence}
              />
            </Panel>
          )}
          <Panel title="Incident report">
            <dl className="grid gap-4 p-4 sm:grid-cols-2">
              <Row label="Category">{c.category.name}</Row>
              <Row label="Incident date">{formatDate(c.incidentDate)}</Row>
              <Row label="Reported">{formatDateTime(c.reportedAt)}{c.reportedBy ? ` · ${c.reportedBy.name}` : ""}</Row>
              <Row label="Department">{c.department}</Row>
              <div className="sm:col-span-2"><Row label="What was reported">{c.description}</Row></div>
            </dl>
          </Panel>
          <Panel title={full ? "Evidence" : "Your evidence"}>
            <div className="p-4"><EvidenceManager caseId={c.id} documents={c.documents} canUpload={c.permissions.uploadEvidence} canRemove={c.permissions.uploadEvidence} /></div>
          </Panel>
          {full && (
            <>
              <Panel title="Student response">
                {c.requests.length === 0 ? (
                  <p className="p-4 text-sm text-muted-foreground">The student has not been asked to respond. They are not aware of this report through this system.</p>
                ) : (
                  <div className="divide-y">
                    {c.requests.map((r) => {
                      const response = c.responses.find((x) => x.requestId === r.id);
                      return (
                        <div key={r.id} className="space-y-2 p-4">
                          <p className="text-xs text-muted-foreground">Requested {formatDateTime(r.requestedAt)}{r.requestedBy ? ` by ${r.requestedBy.name}` : ""} · {r.deadline ? `deadline ${formatDate(r.deadline)}` : "no deadline"} · {REQUEST_STATUS_LABELS[r.status]}</p>
                          <div><p className="text-xs text-muted-foreground">Shared with the student</p><p className="text-sm whitespace-pre-wrap">{r.sharedSummary}</p></div>
                          {response ? (
                            <div className="rounded-md border p-3">
                              <p className="text-xs text-muted-foreground">Student&apos;s response · submitted {formatDateTime(response.submittedAt)}{response.isLate ? " · after the deadline" : ""}</p>
                              <p className="mt-1 text-sm whitespace-pre-wrap">{response.body}</p>
                              {response.attachments.length > 0 && <ul className="mt-2 text-sm">{response.attachments.map((a) => <li key={a.id}><a href={a.href} target="_blank" rel="noopener noreferrer" className="text-informational hover:underline">{a.fileName}</a></li>)}</ul>}
                            </div>
                          ) : r.status === "OPEN" ? <p className="text-sm text-muted-foreground">Awaiting the student&apos;s response.</p> : <p className="text-sm text-muted-foreground">No response was received.</p>}
                        </div>
                      );
                    })}
                  </div>
                )}
              </Panel>
              <Panel title="Review notes (internal)">
                {c.notes.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No notes yet. Notes are never shown to the student.</p> : (
                  <ul className="divide-y">{c.notes.map((n) => <li key={n.id} className="p-4 text-sm"><p className="text-xs text-muted-foreground">{NOTE_LABELS[n.kind]} · {n.author?.name ?? "Unknown"} · {formatDateTime(n.createdAt)}</p><p className="whitespace-pre-wrap">{n.body}</p></li>)}</ul>
                )}
              </Panel>
              <Panel title="Decision and formal action">
                {c.decisions.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No decision has been recorded.</p> : (
                  <ul className="divide-y">
                    {c.decisions.map((d) => (
                      <li key={d.id} className="space-y-1 p-4 text-sm">
                        <p className="flex flex-wrap items-center gap-2"><FindingBadge finding={d.finding} /> <span className="text-xs text-muted-foreground">{d.decidedBy?.name ?? "Unknown"} · {formatDateTime(d.decidedAt)}{d.current ? " · current decision" : " · replaced"}</span></p>
                        <p className="whitespace-pre-wrap">{d.rationale}</p>
                        {d.revisionReason && <p className="text-xs text-muted-foreground">Reason for replacing the earlier decision: {d.revisionReason}</p>}
                        {d.communicatedAt && <p className="text-xs text-muted-foreground">Communicated to the student {formatDateTime(d.communicatedAt)}: “{d.communicationText}”</p>}
                        {c.actions.filter((a) => a.decisionId === d.id).map((a) => <p key={a.id} className="rounded-md border p-2"><span className="font-medium">{ACTION_LABELS[a.kind]}</span>{a.effectiveDate ? ` · effective ${formatDate(a.effectiveDate)}` : ""} — {a.description}</p>)}
                      </li>
                    ))}
                  </ul>
                )}
                {decided && (
                  <div className="border-t p-4"><p className="mb-2 text-sm font-medium">Decision documents</p><EvidenceManager caseId={c.id} documents={c.documents} canUpload={c.permissions.decide && isDecidedStatus(c.status)} canRemove={c.permissions.decide} kind="DECISION_DOCUMENT" /></div>
                )}
              </Panel>
            </>
          )}
        </div>
        <div className="space-y-4">
          <Panel title="Case">
            <dl className="space-y-3 p-4">
              <Row label="Case ID"><span className="font-mono">{c.caseNumber}</span></Row>
              <Row label="Status"><CaseStatusBadge status={c.status} /></Row>
              <Row label="Reviewing authority">{c.reviewer?.name ?? "Unassigned"}</Row>
              {c.closedAt && <Row label="Closed">{formatDateTime(c.closedAt)}{c.closedBy ? ` · ${c.closedBy.name}` : ""}</Row>}
              {c.closeRemarks && <Row label="Closing remarks">{c.closeRemarks}</Row>}
            </dl>
          </Panel>
          <Panel title="Student">
            <dl className="space-y-3 p-4">
              <Row label="Name">{c.student.name}</Row>
              <Row label="Institutional ID"><span className="font-mono">{c.student.institutionalId}</span></Row>
              <Row label="Department">{c.student.department}</Row>
              <Row label="Batch">{c.student.admissionYear}</Row>
            </dl>
          </Panel>
          {history && <History events={history} />}
        </div>
      </div>
    </>
  );
}
