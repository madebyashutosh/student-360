import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AchievementDialog } from "@/components/events/achievement-form";
import { DocumentManager } from "@/components/events/document-manager";
import { AchievementCategoryLabel, LevelLabel, Panel, StudentLink, VerificationBadge } from "@/components/events/events-ui";
import { ResubmitButton, ReviewPanel } from "@/components/events/review-panel";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AppError } from "@/lib/errors/app-error";
import { formatDate, formatDateTime } from "@/lib/utils";
import { denyAccess, requireModulePage } from "@/modules/access";
import { VERIFICATION_ACTION_LABELS, VERIFICATION_STATUS_LABELS, getAchievement, getAchievementHistory, getCapabilities } from "@/modules/events";

export const metadata: Metadata = { title: "Achievement · Student 360" };

const Row = ({ label, children }: { label: string; children: React.ReactNode }) =>
  children ? <div><dt className="text-xs text-muted-foreground">{label}</dt><dd className="text-sm whitespace-pre-wrap">{children}</dd></div> : null;

export default async function AchievementPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireModulePage("events", "VIEW");
  const caps = await getCapabilities(actor);
  const { id } = await params;
  const a = await getAchievement(actor, id).catch((err) => {
    if (err instanceof AppError && err.status === 404) return null;
    if (err instanceof AppError && err.status === 403) return denyAccess();
    throw err;
  });
  if (!a) notFound();
  const history = await getAchievementHistory(actor, id).catch(() => null);
  const mine = caps.student;
  const open = a.status === "PENDING_VERIFICATION" || a.status === "UNDER_REVIEW";

  return (
    <>
      <PageHeader
        title={a.title}
        description={`${a.student.name}${a.student.institutionalId ? ` · ${a.student.institutionalId}` : ""}`}
        breadcrumbs={mine ? [{ label: "Events & Achievements", href: "/events/my-achievements" }, { label: "My Achievements", href: "/events/my-achievements" }, { label: a.title }] : [{ label: "Events & Achievements", href: "/events" }, { label: "Achievement records", href: "/events/achievements" }, { label: a.title }]}
        actions={
          <div className="flex flex-wrap gap-2">
            {a.canEdit && a.status === "CORRECTION_REQUESTED" && <ResubmitButton id={a.id} />}
            {a.canEdit && <AchievementDialog mode="edit" achievement={a} staff={!mine} />}
          </div>
        }
      />
      {a.status === "CORRECTION_REQUESTED" && (
        <Alert variant="warning">
          <AlertTitle>Correction requested{a.reviewedBy ? ` by ${a.reviewedBy.name}` : ""}</AlertTitle>
          <AlertDescription><p className="whitespace-pre-wrap">{a.reviewRemarks}</p>{a.canEdit && <p className="mt-1">Update the record or its documents, then save or resubmit it for review.</p>}</AlertDescription>
        </Alert>
      )}
      {a.status === "REJECTED" && (
        <Alert variant="destructive">
          <AlertTitle>Rejected{a.reviewedBy ? ` by ${a.reviewedBy.name}` : ""}</AlertTitle>
          <AlertDescription><p className="whitespace-pre-wrap">{a.reviewRemarks}</p>{mine && <p className="mt-1">Rejected records cannot be edited. Submit a new achievement if you have more evidence.</p>}</AlertDescription>
        </Alert>
      )}
      {a.status === "PENDING_VERIFICATION" && mine && <Alert variant="info"><AlertTitle>Waiting for verification</AlertTitle><AlertDescription>A reviewer will check this record. You can still edit it until the review starts.</AlertDescription></Alert>}
      {a.status === "UNDER_REVIEW" && mine && <Alert variant="info"><AlertTitle>Under review</AlertTitle><AlertDescription>A reviewer is checking this record. It cannot be edited right now.</AlertDescription></Alert>}
      {a.reviewBlockedReason && <Alert variant="info"><AlertTitle>Another reviewer is needed</AlertTitle><AlertDescription>{a.reviewBlockedReason}</AlertDescription></Alert>}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {a.canReview && (open ? (
            <Panel title="Verification"><ReviewPanel id={a.id} status={a.status as "PENDING_VERIFICATION" | "UNDER_REVIEW"} /></Panel>
          ) : null)}
          <Panel title="Details">
            <dl className="grid gap-4 p-4 sm:grid-cols-2">
              <Row label="Status"><VerificationBadge status={a.status} /></Row>
              <Row label="Record type"><StatusBadge status={a.source === "STAFF" ? "info" : "neutral"}>{a.source === "STAFF" ? "Staff-created" : "Student-submitted"}</StatusBadge></Row>
              <Row label="Category"><AchievementCategoryLabel category={a.category} /></Row>
              <Row label="Level"><LevelLabel level={a.level} /></Row>
              <Row label="Achievement date">{formatDate(a.achievementDate)} · {a.academicYear}</Row>
              <Row label="Position or recognition">{a.position}</Row>
              <Row label="Event or competition">{a.eventName}</Row>
              <Row label="Organizer or issuing institution">{a.organizer}</Row>
              <Row label="Participation">{a.isTeam ? `Team${a.teamMembers.length ? `: ${a.teamMembers.join(", ")}` : ""}` : "Individual"}</Row>
              <Row label="Award or recognition details">{a.awardDetails}</Row>
              <div className="sm:col-span-2"><Row label="Description">{a.description}</Row></div>
              {a.links.length > 0 && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-muted-foreground">Supporting links</dt>
                  <dd><ul className="space-y-0.5 text-sm">{a.links.map((l) => <li key={l} className="truncate"><a href={l} target="_blank" rel="noopener noreferrer nofollow" className="text-informational hover:underline">{l}</a></li>)}</ul></dd>
                </div>
              )}
              {!mine && <div className="sm:col-span-2"><Row label="Student"><StudentLink student={a.student} /></Row></div>}
            </dl>
          </Panel>
          <Panel title="Certificates and supporting documents">
            <div className="p-4">
              <DocumentManager uploadUrl={`/api/v1/achievements/${a.id}/documents`} documents={a.documents} canEdit={a.canEdit} defaultKind={mine ? "CERTIFICATE" : "AWARD_DOCUMENT"} note={a.status === "APPROVED" ? "Adding or removing a document sends this approved record back for verification." : undefined} />
            </div>
          </Panel>
        </div>
        <div className="space-y-4">
          <Panel title="Record">
            <dl className="space-y-3 p-4">
              <Row label={a.source === "STAFF" ? "Created by" : "Submitted by"}>{a.createdBy?.name}</Row>
              <Row label="Created">{formatDateTime(a.createdAt)}</Row>
              <Row label="Last updated">{formatDateTime(a.updatedAt)}</Row>
              <Row label="Version">{a.version}</Row>
              {a.reviewedAt && <Row label="Last decision">{a.reviewedBy?.name} · {formatDateTime(a.reviewedAt)}</Row>}
            </dl>
          </Panel>
          {history && (
            <Panel title="Verification history">
              <ol className="space-y-3 p-4">
                {history.events.map((e) => (
                  <li key={e.id} className="text-sm">
                    <p className="font-medium">{VERIFICATION_ACTION_LABELS[e.action]}</p>
                    <p className="text-xs text-muted-foreground">
                      {e.fromStatus ? `${VERIFICATION_STATUS_LABELS[e.fromStatus]} → ` : ""}{VERIFICATION_STATUS_LABELS[e.toStatus]} · {e.actor?.name ?? "Unknown"} · <time dateTime={e.createdAt.toISOString()}>{formatDateTime(e.createdAt)}</time>
                    </p>
                    {e.remarks && <p className="mt-0.5 whitespace-pre-wrap text-muted-foreground">“{e.remarks}”</p>}
                  </li>
                ))}
              </ol>
              {history.revisions.length > 0 && (
                <details className="border-t px-4 py-2 text-sm">
                  <summary className="cursor-pointer text-muted-foreground">Earlier versions ({history.revisions.length})</summary>
                  <ul className="mt-2 space-y-2">
                    {history.revisions.map((r) => (
                      <li key={r.id} className="rounded-md border p-2 text-xs">
                        <p className="font-medium">Version {r.version} · {r.changedBy?.name ?? "Unknown"} · {formatDateTime(r.createdAt)}</p>
                        <p className="text-muted-foreground">{[r.snapshot.title, r.snapshot.position, r.snapshot.description].filter((v) => typeof v === "string" && v).join(" · ")}</p>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
