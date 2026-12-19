import Link from "next/link";
import { Briefcase, ShieldAlert } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { getStudentPlacements } from "@/modules/placements";
import { PlacementDialog } from "./placement-form";
import { DocumentList, Panel, PlacementStatusBadge, StatGrid, VerificationBadge, formatCtc } from "./placements-ui";

/**
 * Profile tab. The service authorizes against this student; package and documents are returned only to holders of
 * the confidential grant, so a HoD / Dean sees each offer without them.
 */
export async function StudentPlacementsSection({ actor, studentId, studentName, institutionalId }: { actor: Actor; studentId: string; studentName: string; institutionalId: string | null }) {
  const view = await getStudentPlacements(actor, studentId).catch((err: unknown) => {
    if (err instanceof AppError && err.status === 403) return null;
    throw err;
  });
  if (!view) {
    return <EmptyState icon={ShieldAlert} title="Placement records are not available to you" description="You can see this student's profile, but their placement records are restricted to authorized staff." />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">Each offer is its own record. Package details and offer documents are visible only to authorized placement staff and the student.</p>
        {view.canRecord && <PlacementDialog student={{ id: studentId, name: studentName, institutionalId }} canPackage />}
      </div>
      <StatGrid
        stats={[
          { label: "Placement records", value: view.records.length, hint: "Offers recorded" },
          { label: "Live offers", value: view.placedRecords, hint: "Not declined, withdrawn or rejected" },
        ]}
      />
      {view.records.length === 0 ? (
        <EmptyState icon={Briefcase} title="No placement records" description="Placement outcomes recorded for this student appear here." />
      ) : (
        view.records.map((p) => (
          <Panel key={p.id} title={`${p.companyName} · ${p.designation}`} actions={<Link href={`/placements/records/${p.id}`} className="text-xs text-informational hover:underline">Open record</Link>}>
            <dl className="grid gap-3 p-4 sm:grid-cols-3 lg:grid-cols-6">
              <div><dt className="text-xs text-muted-foreground">Placement status</dt><dd className="mt-0.5"><PlacementStatusBadge status={p.status} /></dd></div>
              <div><dt className="text-xs text-muted-foreground">Verification</dt><dd className="mt-0.5"><VerificationBadge status={p.verificationStatus} /></dd></div>
              <div><dt className="text-xs text-muted-foreground">Offer year</dt><dd className="text-sm">{p.offerYear}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Joining year</dt><dd className="text-sm">{p.joiningYear ?? "—"}</dd></div>
              {p.confidentialVisible && <div><dt className="text-xs text-muted-foreground">Package</dt><dd className="text-sm">{formatCtc(p.ctcLpa)}</dd></div>}
            </dl>
            {p.confidentialVisible && p.documents.some((d) => !d.removedAt) && (
              <div className="border-t p-4"><DocumentList documents={p.documents.filter((d) => !d.removedAt)} /></div>
            )}
          </Panel>
        ))
      )}
    </div>
  );
}
