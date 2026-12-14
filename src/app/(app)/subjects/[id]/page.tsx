import { Plus } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EntityReferences } from "@/components/shared/entity-references";
import { HelpHint } from "@/components/shared/help-hint";
import { HistoryPanel } from "@/components/shared/history-panel";
import { PageHeader } from "@/components/shared/page-header";
import { SectionTabs } from "@/components/shared/section-tabs";
import { StatusBadge } from "@/components/shared/status-badge";
import { OfferingFormDialog, SubjectFormDialog, SubjectLifecycleButtons } from "@/components/subjects/subject-actions";
import { OfferingsTable, PlanBadge, VersionHistoryTable } from "@/components/subjects/subject-views";
import { DraftEditor, NewVersionButton, VersionLifecycle } from "@/components/subjects/version-actions";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AppError } from "@/lib/errors/app-error";
import { formatDate } from "@/lib/utils";
import { canAccessModule, requireModulePage } from "@/modules/access";
import { getStructureTree } from "@/modules/institution";
import { getSubjectReferences, getVersionReferences } from "@/modules/references";
import {
  CATEGORY_LABELS, getSubjectDetail, getVersion, listOfferings, listSubjectHistory, listSubjectOptions, listVersions, offeringListQuerySchema,
  type SubjectTab,
} from "@/modules/subjects";
import { parse } from "@/lib/errors/http";
import { structureOptions } from "@/modules/institution/shared";

export const metadata: Metadata = { title: "Subject · Subject Management · Student 360" };

const DETAIL_TABS = ["overview", "offerings", "plans", "references", "history"] as const satisfies readonly SubjectTab[];
const LABELS: Record<(typeof DETAIL_TABS)[number], string> = { overview: "Overview", offerings: "Subject Offerings", plans: "Lecture Plans", references: "References", history: "History" };

export default async function SubjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("subject-management", "VIEW");
  const { id } = await params;
  const sp = await searchParams;
  const subject = await getSubjectDetail(actor, id).catch((e) => { if (e instanceof AppError && e.status === 404) notFound(); throw e; });
  const [create, edit, manage, remove, publish] = await Promise.all([
    canAccessModule(actor, "subject-management", "CREATE"),
    canAccessModule(actor, "subject-management", "EDIT"),
    canAccessModule(actor, "subject-management", "MANAGE"),
    canAccessModule(actor, "subject-management", "DELETE"),
    canAccessModule(actor, "subject-management", "APPROVE"),
  ]);
  const tabs = DETAIL_TABS.filter((t) => t !== "history" || edit);
  const tab = tabs.find((t) => t === sp.tab) ?? "overview";
  const base = `/subjects/${id}`;

  const body = await (async () => {
    switch (tab) {
      case "overview": {
        const [tree, options] = await Promise.all([getStructureTree(actor), listSubjectOptions(actor)]);
        const u = subject.usage;
        return (
          <div className="grid gap-4 lg:grid-cols-3">
            <section className="rounded-lg border bg-card lg:col-span-2" aria-label="Details">
              <h2 className="flex items-center justify-between border-b px-4 py-2 text-sm font-semibold">
                Details
                {edit && subject.isActive && <SubjectFormDialog subject={subject} departments={tree.departments} subjects={options} trigger={<Button size="sm" variant="outline">Edit</Button>} />}
              </h2>
              <dl className="grid gap-x-6 gap-y-3 p-4 text-sm sm:grid-cols-2">
                {[
                  ["Code", <span key="c" className="font-mono text-xs">{subject.code}</span>],
                  ["Category", CATEGORY_LABELS[subject.category]],
                  ["Home department", subject.departmentName],
                  ["Credits", String(subject.credits)],
                  ["Typical semester", String(subject.typicalSemester)],
                  ["Last updated", formatDate(subject.updatedAt)],
                ].map(([k, v]) => <div key={String(k)}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="font-medium">{v}</dd></div>)}
                <div className="sm:col-span-2"><dt className="text-xs text-muted-foreground">Description</dt><dd>{subject.description ?? "—"}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Prerequisites</dt><dd>{subject.prerequisites.length ? subject.prerequisites.map((p) => `${p.code} · ${p.name}`).join(", ") : "None"}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Required by</dt><dd>{subject.requiredBy.length ? subject.requiredBy.map((p) => `${p.code}`).join(", ") : "None"}</dd></div>
              </dl>
            </section>
            <section className="rounded-lg border bg-card" aria-label="Where it is used">
              <h2 className="border-b px-4 py-2 text-sm font-semibold">Where it is used</h2>
              <dl className="divide-y text-sm">
                {([["Active offerings", u.activeOfferings], ["Student allocations", u.allocations], ["Results", u.results], ["Attendance sessions", u.attendanceSessions], ["Section lecture plans", u.sectionPlans], ["Plan versions", u.planVersions]] as const).map(([k, v]) => (
                  <div key={k} className="flex justify-between px-4 py-2"><dt className="text-muted-foreground">{k}</dt><dd className="font-medium tabular-nums">{v}</dd></div>
                ))}
              </dl>
            </section>
          </div>
        );
      }
      case "offerings": {
        const [page, tree] = await Promise.all([listOfferings(actor, parse(offeringListQuerySchema, { ...sp, subjectId: id, status: sp.status ?? "all" })), getStructureTree(actor)]);
        return (
          <div className="space-y-3">
            {edit && subject.isActive && <div className="flex justify-end"><OfferingFormDialog subjectId={id} options={structureOptions(tree)} trigger={<Button><Plus /> New offering</Button>} /></div>}
            <OfferingsTable page={page} params={{ ...sp }} pathname={base} canWrite={edit} showSubject={false} />
          </div>
        );
      }
      case "plans": {
        const versions = await listVersions(actor, id);
        const selected = sp.version ? versions.find((v) => v.id === sp.version) : undefined;
        const detail = selected ? await getVersion(actor, selected.id) : null;
        const published = versions.find((v) => v.status === "PUBLISHED");
        const hasDraft = versions.some((v) => v.status === "DRAFT");
        return (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground">{published ? <>Current published version: <span className="font-medium text-foreground">v{published.version} · {published.title}</span></> : "No published version yet."}</p>
              {(create || edit) && subject.isActive && (
                <div className="flex gap-2">
                  {published && <NewVersionButton subjectId={id} basedOn={published} disabled={hasDraft} />}
                  <NewVersionButton subjectId={id} disabled={hasDraft} />
                </div>
              )}
            </div>
            {hasDraft && edit && <p className="text-xs text-muted-foreground">A draft already exists. Publish or discard it before starting another.</p>}
            <VersionHistoryTable versions={versions} subjectId={id} selected={sp.version} />
            {detail && selected && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-sm font-semibold">Version {detail.version} · {detail.title} <PlanBadge status={detail.status} /></h2>
                  <div className="flex gap-2">
                    <VersionLifecycle version={detail} can={{ publish: publish || manage, archive: manage }} />
                    {detail.status !== "DRAFT" && edit && subject.isActive && <NewVersionButton subjectId={id} basedOn={detail} disabled={hasDraft} label="Revise as new version" />}
                  </div>
                </div>
                {detail.status === "DRAFT" && edit ? <DraftEditor key={detail.updatedAt} version={detail} /> : (
                  <div className="rounded-lg border">
                    <Table>
                      <TableHeader><TableRow><TableHead className="w-12">#</TableHead><TableHead>Type</TableHead><TableHead>Topic</TableHead><TableHead className="text-right">Minutes</TableHead></TableRow></TableHeader>
                      <TableBody>
                        {detail.topics.map((t, i) => <TableRow key={i}><TableCell className="tabular-nums">{i + 1}</TableCell><TableCell><StatusBadge status={t.type === "THEORY" ? "info" : "neutral"}>{t.type === "THEORY" ? "Theory" : "Practical"}</StatusBadge></TableCell><TableCell>{t.topic}</TableCell><TableCell className="text-right tabular-nums">{t.durationMinutes ?? "—"}</TableCell></TableRow>)}
                      </TableBody>
                    </Table>
                  </div>
                )}
                <EntityReferences title={`Version ${detail.version} references`} id="version-references" groups={(await getVersionReferences(actor, detail.id)).groups} />
              </div>
            )}
          </div>
        );
      }
      case "references":
        return <EntityReferences groups={(await getSubjectReferences(actor, id)).groups} />;
      case "history":
        return <HistoryPanel entries={await listSubjectHistory(actor, id)} />;
    }
  })();

  return (
    <div className="space-y-4">
      <PageHeader
        title={`${subject.code} · ${subject.name}`}
        description={subject.description ?? undefined}
        breadcrumbs={[{ label: "Academic Operations" }, { label: "Subject Management", href: "/subjects?tab=catalogue" }, { label: subject.code }]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {subject.isActive ? <StatusBadge status="success">Active</StatusBadge> : <StatusBadge status="neutral">Archived</StatusBadge>}
            <SubjectLifecycleButtons subject={subject} can={{ archive: manage, remove: remove }} redirectTo="/subjects?tab=catalogue" />
            <HelpHint to="subjectManagement" />
          </div>
        }
      />
      <SectionTabs label="Subject sections" tabs={tabs.map((t) => ({ href: t === "overview" ? base : `${base}?tab=${t}`, label: LABELS[t], active: t === tab }))} />
      {body}
    </div>
  );
}
