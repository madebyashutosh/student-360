import { Plus, ShieldAlert, X } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/shared/empty-state";
import { EntityReferences } from "@/components/shared/entity-references";
import { HelpHint } from "@/components/shared/help-hint";
import { HistoryPanel } from "@/components/shared/history-panel";
import { PageHeader } from "@/components/shared/page-header";
import { SectionTabs } from "@/components/shared/section-tabs";
import { UrlFilters } from "@/components/shared/url-filters";
import { OfferingFormDialog, SubjectFormDialog } from "@/components/subjects/subject-actions";
import { OverviewPanel } from "@/components/subjects/overview-panel";
import { CatalogueTable, OfferingsTable, PlansTable } from "@/components/subjects/subject-views";
import { FacultyAssignments } from "@/components/subjects/faculty-assignments";
import { Button } from "@/components/ui/button";
import { AppError } from "@/lib/errors/app-error";
import { parse } from "@/lib/errors/http";
import { getAssignmentOptions, listFaculty, listManagedAssignments } from "@/modules/attendance";
import { canAccessModule, requireModulePage } from "@/modules/access";
import { getStructureTree } from "@/modules/institution";
import { getCatalogueReferences } from "@/modules/references";
import {
  CATEGORY_LABELS, SUBJECT_CATEGORIES, SUBJECT_TAB_LABELS, SUBJECT_TABS, findDuplicateCandidates, getSubjectOverview, listCatalogue, listOfferings,
  listPlanVersions, listSubjectHistory, listSubjectOptions, offeringListQuerySchema, planListQuerySchema, subjectListQuerySchema, type SubjectTab,
} from "@/modules/subjects";
import { sectionOptionLabel, structureOptions } from "@/modules/institution/shared";

export const metadata: Metadata = { title: "Subject Management · Student 360" };

type SearchParams = Record<string, string | undefined>;

export default async function SubjectsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const actor = await requireModulePage("subject-management", "VIEW");
  const sp = await searchParams;
  const [create, edit, manage] = await Promise.all([
    canAccessModule(actor, "subject-management", "CREATE"),
    canAccessModule(actor, "subject-management", "EDIT"),
    canAccessModule(actor, "subject-management", "MANAGE"),
  ]);
  const tabs = SUBJECT_TABS.filter((t) => (t !== "history" || edit) && (t !== "assignments" || manage));
  const tab: SubjectTab = tabs.find((t) => t === sp.tab) ?? "overview";
  const [tree, subjectOptions] = await Promise.all([getStructureTree(actor), listSubjectOptions(actor)]);
  const structure = structureOptions(tree);
  const deptOptions = structure.departments.map((d) => ({ value: d.id, label: d.name }));
  const subjOptionsList = subjectOptions.map((s) => ({ value: s.id, label: `${s.code} · ${s.name}` }));

  const body = await (async () => {
    switch (tab) {
      case "overview": {
        const [overview, duplicates] = await Promise.all([getSubjectOverview(actor), findDuplicateCandidates(actor)]);
        return <OverviewPanel overview={overview} duplicates={duplicates} />;
      }
      case "catalogue": {
        const query = parse(subjectListQuerySchema, sp);
        const page = await listCatalogue(actor, query);
        const clearFilter = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (v && k !== "plan" && k !== "page" && k !== "pageSize" ? [[k, v]] : []))).toString();
        return (
          <div className="space-y-3">
            {query.plan === "none" && (
              <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-l-[3px] border-l-chart-pending bg-card px-4 py-2 text-sm">
                <span><b className="tabular-nums">{page.total}</b> active subject(s) without a published lecture plan</span>
                <Link href={`/subjects?${clearFilter}`} className="inline-flex items-center gap-1 text-xs font-medium text-informational hover:underline"><X className="size-3.5" aria-hidden />Clear filter · show full catalogue</Link>
              </div>
            )}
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
      case "assignments": {
        const filter = {
          academicYear: sp.academicYear || undefined,
          programId: sp.programId || undefined,
          sectionId: sp.sectionId || undefined,
          subjectId: sp.subjectId || undefined,
          facultyId: sp.facultyId || undefined,
          semester: Number(sp.semester) || undefined,
        };
        const data = await Promise.all([getAssignmentOptions(actor), listManagedAssignments(actor, filter), listFaculty(actor)]).catch((err: unknown) => {
          if (err instanceof AppError && err.status === 403) return null;
          throw err;
        });
        if (!data) return <EmptyState icon={ShieldAlert} title="You cannot manage faculty assignments" description="Assigning faculty needs the Manage permission for Subject Management in your department." />;
        const [assignmentOptions, assignments, faculty] = data;
        const optionTree = assignmentOptions.structure;
        return (
          <div className="space-y-3">
            <UrlFilters searchLabel={null} filters={[
              { key: "academicYear", label: "Academic year", all: "All years", options: assignmentOptions.academicYears.map((y) => ({ value: y, label: y })) },
              { key: "programId", label: "Program", all: "All programs", options: optionTree.programs.map((p) => ({ value: p.id, label: p.name })) },
              { key: "sectionId", label: "Section", all: "All sections", options: optionTree.sections.map((c) => ({ value: c.id, label: sectionOptionLabel(optionTree, c) })), width: "w-56" },
              { key: "semester", label: "Semester", all: "All semesters", options: Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: `Semester ${i + 1}` })) },
              { key: "subjectId", label: "Subject", all: "All subjects", options: assignmentOptions.subjects.map((x) => ({ value: x.id, label: `${x.code} · ${x.name}` })), width: "w-56" },
              { key: "facultyId", label: "Faculty", all: "All faculty", options: faculty.map((f) => ({ value: f.id, label: f.name })) },
            ]} />
            <FacultyAssignments options={assignmentOptions} assignments={assignments} faculty={faculty} filtered={Object.values(filter).some(Boolean)} canAssign={manage} />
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
