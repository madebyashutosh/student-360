import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DeletePlacementButton } from "@/components/placements/delete-button";
import { DocumentManager } from "@/components/placements/document-manager";
import { PlacementDialog } from "@/components/placements/placement-form";
import { Panel, PlacementStatusBadge, StudentLink, VerificationBadge, formatCtc } from "@/components/placements/placements-ui";
import { ReviewPanel } from "@/components/placements/review-panel";
import { PageHeader } from "@/components/shared/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AppError } from "@/lib/errors/app-error";
import { formatDateTime } from "@/lib/utils";
import { denyAccess } from "@/modules/access";
import { EVENT_ACTION_LABELS, VERIFICATION_LABELS, getPlacement, getPlacementHistory, type HistoryEventView } from "@/modules/placements";
import { requirePlacementsPage } from "../../guards";

export const metadata: Metadata = { title: "Placement record · Student 360" };

const Row = ({ label, children }: { label: string; children: React.ReactNode }) =>
  children ? <div className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="text-sm whitespace-pre-wrap">{children}</dd></div> : null;

const describeChange = (field: string, c: { from: unknown; to: unknown }) => `${field}: ${String(c.from ?? "—")} → ${String(c.to ?? "—")}`;
const FIELD_LABELS: Record<string, string> = { companyName: "Company", designation: "Designation", status: "Status", offerYear: "Offer year", joiningYear: "Joining year", ctcLpa: "Package", document: "Document" };

function History({ events }: { events: HistoryEventView[] }) {
  return (
    <Panel title="Record history">
      <ol className="space-y-3 p-4">
        {events.map((e) => (
          <li key={e.id} className="text-sm">
            <p className="font-medium">{EVENT_ACTION_LABELS[e.action]}</p>
            <p className="text-xs text-muted-foreground">
              {e.fromStatus && e.toStatus && e.fromStatus !== e.toStatus ? `${VERIFICATION_LABELS[e.fromStatus]} → ${VERIFICATION_LABELS[e.toStatus]} · ` : ""}
              {e.actor?.name ?? "Unknown"} · <time dateTime={e.createdAt.toISOString()}>{formatDateTime(e.createdAt)}</time>
            </p>
            {e.changes && <ul className="mt-0.5 text-xs text-muted-foreground">{Object.entries(e.changes).map(([k, c]) => <li key={k}>{describeChange(FIELD_LABELS[k] ?? k, c)}</li>)}</ul>}
            {e.remarks && <p className="mt-0.5 whitespace-pre-wrap text-muted-foreground">“{e.remarks}”</p>}
          </li>
        ))}
      </ol>
    </Panel>
  );
}

export default async function PlacementDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const { caps, actor } = await requirePlacementsPage();
  const { id } = await params;
  const p = await getPlacement(actor, id).catch((err) => {
    if (err instanceof AppError && err.status === 404) return null;
    if (err instanceof AppError && err.status === 403) return denyAccess();
    throw err;
  });
  if (!p) notFound();
  const history = await getPlacementHistory(actor, id).catch(() => null);
  const mine = caps.student;

  return (
    <>
      <PageHeader
        title={p.companyName}
        description={`${p.designation} · ${p.student.name}${p.student.institutionalId ? ` · ${p.student.institutionalId}` : ""}`}
        breadcrumbs={[{ label: "Placement Records", href: mine ? undefined : "/placements" }, { label: mine ? "My placements" : "Placed students", href: "/placements/records" }, { label: p.companyName }]}
        actions={
          <div className="flex flex-wrap gap-2">
            {p.canEdit && <PlacementDialog placement={p} canPackage={p.confidentialVisible} />}
            {p.canDelete && <DeletePlacementButton id={p.id} label={`${p.companyName} · ${p.designation}`} redirectTo="/placements/records" />}
          </div>
        }
      />
      {p.verificationStatus === "CORRECTION_REQUESTED" && (
        <Alert variant="warning"><AlertTitle>Correction requested{p.reviewedBy ? ` by ${p.reviewedBy.name}` : ""}</AlertTitle><AlertDescription><p className="whitespace-pre-wrap">{p.reviewRemarks}</p>{p.canEdit && <p className="mt-1">Update the record or its documents; it returns to verification once saved.</p>}</AlertDescription></Alert>
      )}
      {p.verificationStatus === "REJECTED" && (
        <Alert variant="destructive"><AlertTitle>Rejected{p.reviewedBy ? ` by ${p.reviewedBy.name}` : ""}</AlertTitle><AlertDescription><p className="whitespace-pre-wrap">{p.reviewRemarks}</p></AlertDescription></Alert>
      )}
      {p.verificationStatus === "PENDING" && mine && <Alert variant="info"><AlertTitle>Waiting for verification</AlertTitle><AlertDescription>Placement staff will review this record.</AlertDescription></Alert>}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {p.canVerify && (
            <Panel title="Verification"><ReviewPanel id={p.id} status={p.verificationStatus} /></Panel>
          )}
          <Panel title="Placement details">
            <dl className="grid gap-4 p-4 sm:grid-cols-2">
              <Row label="Placement status"><PlacementStatusBadge status={p.status} /></Row>
              <Row label="Verification status"><VerificationBadge status={p.verificationStatus} /></Row>
              <Row label="Company">{p.companyName}</Row>
              <Row label="Job role or designation">{p.designation}</Row>
              <Row label="Offer year">{p.offerYear}</Row>
              <Row label="Joining year">{p.joiningYear ?? "Not recorded"}</Row>
              {p.confidentialVisible && <Row label="Package (CTC)">{formatCtc(p.ctcLpa)}</Row>}
            </dl>
          </Panel>
          <Panel title="Student">
            <div className="grid gap-4 p-4 sm:grid-cols-2">
              <Row label="Name and institutional ID"><StudentLink student={p.student} /></Row>
              <Row label="Department">{p.student.department}</Row>
              <Row label="Batch">{p.student.admissionYear}</Row>
              <Row label="Semester">{p.student.semester}</Row>
            </div>
          </Panel>
          {p.confidentialVisible && (
            <Panel title="Offer letter and supporting documents">
              <div className="p-4"><DocumentManager placementId={p.id} documents={p.documents} canEdit={p.canEdit} /></div>
            </Panel>
          )}
        </div>
        <div className="space-y-4">
          <Panel title="Record">
            <dl className="space-y-3 p-4">
              <Row label="Created by">{p.createdBy?.name}</Row>
              <Row label="Created">{formatDateTime(p.createdAt)}</Row>
              <Row label="Last updated">{formatDateTime(p.updatedAt)}{p.updatedBy ? ` · ${p.updatedBy.name}` : ""}</Row>
              {p.reviewedAt && <Row label="Last decision">{p.reviewedBy?.name} · {formatDateTime(p.reviewedAt)}</Row>}
            </dl>
          </Panel>
          {history && <History events={history} />}
        </div>
      </div>
    </>
  );
}
