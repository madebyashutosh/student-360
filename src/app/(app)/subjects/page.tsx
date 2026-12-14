import { Plus } from "lucide-react";
import type { Metadata } from "next";
import { EntityReferences } from "@/components/shared/entity-references";
import { HelpHint } from "@/components/shared/help-hint";
import { HistoryPanel } from "@/components/shared/history-panel";
import { PageHeader } from "@/components/shared/page-header";
import { SectionTabs } from "@/components/shared/section-tabs";
import { UrlFilters } from "@/components/shared/url-filters";
import { OfferingFormDialog, SubjectFormDialog } from "@/components/subjects/subject-actions";
import { CatalogueTable, OfferingsTable, OverviewPanel, PlansTable } from "@/components/subjects/subject-views";
import { Button } from "@/components/ui/button";
import { parse } from "@/lib/errors/http";
import { canAccessModule, requireModulePage } from "@/modules/access";
import { getStructureTree } from "@/modules/institution";
import { getCatalogueReferences } from "@/modules/references";
import {
  CATEGORY_LABELS, SUBJECT_CATEGORIES, SUBJECT_TAB_LABELS, SUBJECT_TABS, findDuplicateCandidates, getSubjectOverview, listCatalogue, listOfferings,
  listPlanVersions, listSubjectHistory, listSubjectOptions, offeringListQuerySchema, planListQuerySchema, subjectListQuerySchema, type SubjectTab,
} from "@/modules/subjects";

export const metadata: Metadata = { title: "Subject Management · Student 360" };

type SearchParams = Record<string, string | undefined>;

export default async function SubjectsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const actor = await requireModulePage("subject-management", "VIEW");
  const sp = await searchParams;
  const [create, edit] = await Promise.all([
    canAccessModule(actor, "subject-management", "CREATE"),
    canAccessModule(actor, "subject-management", "EDIT"),
  ]);
  const tabs = SUBJECT_TABS.filter((t) => t !== "history" || edit);
  const tab: SubjectTab = tabs.find((t) => t === sp.tab) ?? "overview";
  const [tree, subjectOptions] = await Promise.all([getStructureTree(actor), listSubjectOptions(actor)]);
  const structure = {
    departments: tree.departments.map((d) => ({ id: d.id, name: d.name })),
    programs: tree.programs.map((p) => ({ id: p.id, name: p.name, departmentId: p.departmentId })),
    batches: tree.batches.map((b) => ({ id: b.id, name: b.name, departmentId: b.departmentId, programId: b.programId })),
    divisions: tree.divisions.map((d) => ({ id: d.id, name: d.name, batchId: d.batchId })),
  };
  const deptOptions = structure.departments.map((d) => ({ value: d.id, label: d.name }));
  const subjOptionsList = subjectOptions.map((s) => ({ value: s.id, label: `${s.code} · ${s.name}` }));

  const body = await (async () => {
    switch (tab) {
      case "overview": {
        const [overview, duplicates] = await Promise.all([getSubjectOverview(actor), findDuplicateCandidates(actor)]);
        return <OverviewPanel overview={overview} duplicates={duplicates} />;
      }
      case "catalogue": {
        const page = await listCatalogue(actor, parse(subjectListQuerySchema, sp));
        return (
          <div className="space-y-3">
            <UrlFilters searchLabel="Search code or name" filters={[
              { key: "status", label: "Status", all: "Active", options: [{ value: "archived", label: "Archived" }, { value: "all", label: "All" }] },
              { key: "departmentId", label: "Department", all: "All departments", options: deptOptions },
              { key: "category", label: "Category", all: "All categories", options: SUBJECT_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c] })) },
              { key: "sort", label: "Sort by", all: "Sort: code", options: [{ value: "name", label: "Name" }, { value: "credits", label: "Credits" }, { value: "updated", label: "Recently updated" }] },
            ]}>
              {create && <SubjectFormDialog departments={structure.departments} subjects={subjectOptions} trigger={<Button><Plus /> New subject</Button>} />}
            </UrlFilters>
            <CatalogueTable page={page} params={sp} can={{ write: edit }} departments={structure.departments} subjectOptions={subjectOptions} />
          </div>
        );
      }
      case "offerings": {
        const page = await listOfferings(actor, parse(offeringListQuerySchema, sp));
        return (
          <div className="space-y-3">
            <UrlFilters searchLabel="Search subject" filters={[
              { key: "subjectId", label: "Subject", all: "All subjects", options: subjOptionsList, width: "w-56" },
              { key: "departmentId", label: "Department", all: "All departments", options: deptOptions },
              { key: "semester", label: "Semester", all: "All semesters", options: Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: `Semester ${i + 1}` })) },
              { key: "status", label: "Status", all: "Active", options: [{ value: "archived", label: "Archived" }, { value: "all", label: "All" }] },
            ]}>
              {edit && <OfferingFormDialog subjectOptions={subjectOptions} options={structure} trigger={<Button><Plus /> New offering</Button>} />}
            </UrlFilters>
            <OfferingsTable page={page} params={{ ...sp, tab: "offerings" }} pathname="/subjects" canWrite={edit} />
          </div>
        );
      }
      case "plans": {
        const page = await listPlanVersions(actor, parse(planListQuerySchema, sp));
        return (
          <div className="space-y-3">
            <UrlFilters searchLabel="Search subject or title" filters={[
              { key: "status", label: "Status", all: "All statuses", options: [{ value: "DRAFT", label: "Draft" }, { value: "PUBLISHED", label: "Published" }, { value: "ARCHIVED", label: "Archived" }] },
              { key: "departmentId", label: "Department", all: "All departments", options: deptOptions },
            ]} />
            <PlansTable page={page} params={sp} />
          </div>
        );
      }
      case "references":
        return <EntityReferences title="Catalogue references" groups={await getCatalogueReferences(actor)} />;
      case "history":
        return <HistoryPanel entries={await listSubjectHistory(actor)} />;
    }
  })();

  return (
    <div className="space-y-4">
      <PageHeader
        title="Subject Management"
        description="One universal catalogue of subjects, where each is offered, and its versioned lecture plans."
        breadcrumbs={[{ label: "Academic Operations" }, { label: "Subject Management" }]}
        actions={<HelpHint to="subjectManagement" />}
      />
      <SectionTabs label="Subject Management sections" tabs={tabs.map((t) => ({ href: `/subjects?tab=${t}`, label: SUBJECT_TAB_LABELS[t], active: t === tab }))} />
      {body}
    </div>
  );
}
