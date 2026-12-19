import Link from "next/link";
import { Award, ShieldAlert } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { DocumentList } from "@/components/shared/document-list";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { formatDate } from "@/lib/utils";
import { getRecognitionOptions, getStudentRecognition, listCategories } from "@/modules/recognition";
import { RecognitionDialog } from "./recognition-form";
import { Panel, RecognitionStatusBadge, StatGrid } from "./recognition-ui";

/**
 * Profile tab. The service authorizes against this student; students see their own active recognitions. Conduct records
 * are a different module and never appear here.
 */
export async function StudentRecognitionSection({ actor, studentId, studentName, institutionalId }: { actor: Actor; studentId: string; studentName: string; institutionalId: string | null }) {
  const view = await getStudentRecognition(actor, studentId).catch((err: unknown) => {
    if (err instanceof AppError && err.status === 403) return null;
    throw err;
  });
  if (!view) return <EmptyState icon={ShieldAlert} title="Recognition is not available to you" description="You can see this student's profile, but their recognition records are limited to authorized staff." />;

  const [catalog, options] = view.canRecord ? await Promise.all([listCategories(actor), getRecognitionOptions(actor)]) : [[], null];
  const active = view.records.filter((r) => r.status === "ACTIVE");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">Recognition and appreciation recorded by the institution.</p>
        {view.canRecord && options && <RecognitionDialog student={{ id: studentId, name: studentName, institutionalId }} catalog={catalog} departments={options.departments} />}
      </div>
      <StatGrid stats={[{ label: "Recognitions", value: active.length, hint: "Active records" }, { label: "Categories", value: new Set(active.map((r) => r.category.id)).size, hint: "Distinct categories" }]} />
      {view.records.length === 0 ? (
        <EmptyState icon={Award} title="No recognition yet" description="Recognition and appreciation recorded for this student appears here." />
      ) : (
        view.records.map((r) => (
          <Panel key={r.id} title={r.title} actions={<Link href={`/recognition/records/${r.id}`} className="text-xs text-informational hover:underline">Open</Link>}>
            <dl className="grid gap-3 p-4 sm:grid-cols-3 lg:grid-cols-5">
              <div><dt className="text-xs text-muted-foreground">Category</dt><dd className="text-sm">{r.category.name}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Badge</dt><dd className="text-sm">{r.badge?.name ?? "—"}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Date</dt><dd className="text-sm">{formatDate(r.recognitionDate)}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Issued by</dt><dd className="text-sm">{r.issuingAuthority ?? r.issuingDepartment?.name ?? "—"}</dd></div>
              {r.status !== "ACTIVE" && <div><dt className="text-xs text-muted-foreground">Status</dt><dd className="mt-0.5"><RecognitionStatusBadge status={r.status} /></dd></div>}
            </dl>
            {r.remarks && <p className="border-t px-4 py-3 text-sm whitespace-pre-wrap">{r.remarks}</p>}
            {r.documents.some((d) => !d.removedAt) && <div className="border-t p-4"><DocumentList documents={r.documents.filter((d) => !d.removedAt)} /></div>}
          </Panel>
        ))
      )}
    </div>
  );
}
