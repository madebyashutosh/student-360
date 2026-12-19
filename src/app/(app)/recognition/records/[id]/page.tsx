import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DocumentManager } from "@/components/recognition/document-manager";
import { RecognitionDialog } from "@/components/recognition/recognition-form";
import { Panel, RecognitionStatusBadge, StudentLink } from "@/components/recognition/recognition-ui";
import { DeleteButton, StatusButton } from "@/components/recognition/record-actions";
import { PageHeader } from "@/components/shared/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AppError } from "@/lib/errors/app-error";
import { formatDate, formatDateTime } from "@/lib/utils";
import { denyAccess } from "@/modules/access";
import { getRecognition, getRecognitionOptions, listCategories } from "@/modules/recognition";
import { requireRecognitionPage } from "../../guards";

export const metadata: Metadata = { title: "Recognition · Student 360" };

const Row = ({ label, children }: { label: string; children: React.ReactNode }) =>
  children ? <div className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="text-sm whitespace-pre-wrap">{children}</dd></div> : null;

export default async function RecognitionDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const { caps, actor } = await requireRecognitionPage();
  const { id } = await params;
  const r = await getRecognition(actor, id).catch((err) => {
    if (err instanceof AppError && err.status === 404) return null;
    if (err instanceof AppError && err.status === 403) return denyAccess();
    throw err;
  });
  if (!r) notFound();
  const [catalog, options] = r.canEdit ? await Promise.all([listCategories(actor), getRecognitionOptions(actor)]) : [[], null];

  return (
    <>
      <PageHeader
        title={r.title}
        description={`${r.student.name}${r.student.institutionalId ? ` · ${r.student.institutionalId}` : ""}`}
        breadcrumbs={[{ label: "Recognition", href: caps.student ? undefined : "/recognition" }, { label: caps.student ? "My recognition" : "Directory", href: "/recognition/records" }, { label: r.title }]}
        actions={
          r.canEdit && options ? (
            <div className="flex flex-wrap gap-2">
              <RecognitionDialog recognition={r} catalog={catalog} departments={options.departments} />
              <StatusButton id={r.id} status={r.status} />
              {r.canDelete && <DeleteButton id={r.id} label={r.title} redirectTo="/recognition/records" />}
            </div>
          ) : undefined
        }
      />
      {r.status === "WITHDRAWN" && (
        <Alert variant="warning"><AlertTitle>Withdrawn{r.withdrawnBy ? ` by ${r.withdrawnBy.name}` : ""}</AlertTitle><AlertDescription><p className="whitespace-pre-wrap">{r.withdrawnReason}</p><p className="mt-1">This recognition is hidden from the student and is not counted in statistics.</p></AlertDescription></Alert>
      )}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Panel title="Recognition details">
            <dl className="grid gap-4 p-4 sm:grid-cols-2">
              <Row label="Category">{r.category.name}</Row>
              <Row label="Badge">{r.badge?.name ?? "No badge"}</Row>
              <Row label="Recognition date">{formatDate(r.recognitionDate)}</Row>
              <Row label="Status"><RecognitionStatusBadge status={r.status} /></Row>
              <Row label="Issuing department">{r.issuingDepartment?.name}</Row>
              <Row label="Issuing authority">{r.issuingAuthority}</Row>
              <div className="sm:col-span-2"><Row label="Appreciation remarks">{r.remarks}</Row></div>
            </dl>
          </Panel>
          <Panel title="Certificates and supporting documents">
            <div className="p-4"><DocumentManager recognitionId={r.id} documents={r.documents} canEdit={r.canEdit} /></div>
          </Panel>
        </div>
        <div className="space-y-4">
          <Panel title="Student">
            <div className="space-y-3 p-4">
              <Row label="Name and institutional ID"><StudentLink student={r.student} /></Row>
              <Row label="Department">{r.student.department}</Row>
              <Row label="Batch">{r.student.admissionYear}</Row>
            </div>
          </Panel>
          <Panel title="Record">
            <dl className="space-y-3 p-4">
              <Row label="Recorded by">{r.createdBy?.name}</Row>
              <Row label="Recorded">{formatDateTime(r.createdAt)}</Row>
              <Row label="Last updated">{formatDateTime(r.updatedAt)}{r.updatedBy ? ` · ${r.updatedBy.name}` : ""}</Row>
            </dl>
          </Panel>
        </div>
      </div>
    </>
  );
}
