import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";
import { FindingBadge, Panel } from "@/components/conduct/conduct-ui";
import { ResponseForm } from "@/components/conduct/response-form";
import { DocumentList } from "@/components/shared/document-list";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { formatDate, formatDateTime } from "@/lib/utils";
import { ACTION_LABELS, REQUEST_STATUS_LABELS, listMyCases } from "@/modules/conduct";
import { requireStudentPage } from "../guards";

export const metadata: Metadata = { title: "Matters shared with me · Student 360" };

export default async function MyConductMattersPage() {
  const { actor } = await requireStudentPage();
  const cases = await listMyCases(actor);

  return (
    <>
      <PageHeader
        title="Matters shared with me"
        description="Matters the institution has formally asked you to respond to, your responses, and any outcome communicated to you. Nothing else about a matter is shown here."
        breadcrumbs={[{ label: "My profile", href: `/students/${actor.userId}` }, { label: "Matters shared with me" }]}
      />
      {cases.length === 0 ? (
        <EmptyState icon={ShieldCheck} title="Nothing for you here" description="There are no matters waiting for your response." />
      ) : (
        cases.map((c) => (
          <Panel key={c.id} title={`Matter ${c.caseNumber}`}>
            <div className="divide-y">
              {c.canRespond && <div className="p-4"><Alert variant="warning"><AlertTitle>Your response is requested</AlertTitle><AlertDescription>You have the right to respond. Read what you are asked about below and submit your response.</AlertDescription></Alert></div>}
              {c.requests.map((r) => (
                <div key={r.id} className="space-y-2 p-4">
                  <p className="text-xs text-muted-foreground">Requested {formatDateTime(r.requestedAt)} · {r.deadline ? `please respond by ${formatDate(r.deadline)}` : "no deadline set"} · {REQUEST_STATUS_LABELS[r.status]}</p>
                  <p className="text-sm whitespace-pre-wrap">{r.sharedSummary}</p>
                  {r.response && (
                    <div className="rounded-md border p-3">
                      <p className="text-xs text-muted-foreground">Your response · submitted {formatDateTime(r.response.submittedAt)}{r.response.isLate ? " · after the deadline" : ""}</p>
                      <p className="mt-1 text-sm whitespace-pre-wrap">{r.response.body}</p>
                      {r.response.attachments.length > 0 && <div className="mt-2"><DocumentList documents={r.response.attachments} /></div>}
                    </div>
                  )}
                </div>
              ))}
              {c.evidence.length > 0 && <div className="space-y-2 p-4"><p className="text-sm font-medium">Documents shared with you</p><DocumentList documents={c.evidence} /></div>}
              {c.canRespond && <ResponseForm caseId={c.id} />}
              {c.outcome && (
                <div className="space-y-2 p-4">
                  <p className="text-sm font-medium">Outcome communicated to you</p>
                  <p className="flex flex-wrap items-center gap-2 text-sm"><FindingBadge finding={c.outcome.finding} /> <span className="text-xs text-muted-foreground">{formatDateTime(c.outcome.communicatedAt)}</span></p>
                  {c.outcome.message && <p className="text-sm whitespace-pre-wrap">{c.outcome.message}</p>}
                  {c.outcome.actions.map((a, i) => <p key={i} className="rounded-md border p-2 text-sm"><span className="font-medium">{ACTION_LABELS[a.kind]}</span>{a.effectiveDate ? ` · effective ${formatDate(a.effectiveDate)}` : ""} — {a.description}</p>)}
                  {c.outcome.documents.length > 0 && <DocumentList documents={c.outcome.documents} />}
                </div>
              )}
            </div>
          </Panel>
        ))
      )}
    </>
  );
}
