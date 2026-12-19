import type { Metadata } from "next";
import Link from "next/link";
import { StructureSummary, type Metric } from "@/components/admin/structure/overview/metric-strip";
import { RelationshipExplorer } from "@/components/admin/structure/relationships/relationship-explorer";
import { UnitsPreview } from "@/components/admin/structure/overview/units-preview";
import { ConfigHealth, Panel, RecentActivity, type OverviewCan } from "@/components/admin/structure/overview/overview-sections";
import { QuickActions } from "@/components/admin/structure/overview/quick-actions";
import { StructureManager } from "@/components/admin/structure/structure-manager";
import { HistoryPanel } from "@/components/shared/history-panel";
import { EmptyState } from "@/components/shared/empty-state";
import { EntityReferences } from "@/components/shared/entity-references";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { SectionTabs } from "@/components/shared/section-tabs";
import { UrlFilters } from "@/components/shared/url-filters";
import { AcademicPeriodsGuide } from "@/components/shared/academic-periods-guide";
import { Button } from "@/components/ui/button";
import { Network, Plus } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { canAccessModule, requireModulePage } from "@/modules/access";
import { getStructureHierarchy, getStructureOverview, getStructureTree, listAcademicYears, listStructureHistory, type StructureKind, type StructureOverview, type StructureTree } from "@/modules/institution";
import { getStructureReferences, isStructureKind } from "@/modules/references";
import { emptyTree, sectionOptionLabel } from "@/modules/institution/shared";

export const metadata: Metadata = { title: "Institutional Structure · Student 360" };

const TABS = [
  ["overview", "Overview"],
  ["relationships", "Relationships"],
  ["hierarchy", "Hierarchy"],
  ["periods", "Academic Periods"],
  ["references", "References"],
  ["history", "History"],
] as const;
type Tab = (typeof TABS)[number][0];

const HIERARCHY_KINDS: StructureKind[] = ["schools", "departments", "programs", "sections"];
const KIND_LABEL: Record<StructureKind, string> = { schools: "School", departments: "Department", programs: "Program", sections: "Section", semesters: "Semester" };
const REFERENCE_KINDS: StructureKind[] = [...HIERARCHY_KINDS, "semesters"];

const entityOptions = (tree: StructureTree, kind: StructureKind) => {
  const dept = (id: string) => tree.departments.find((d) => d.id === id)?.code ?? "";
  switch (kind) {
    case "schools": return tree.schools.map((s) => ({ value: s.id, label: `${s.code} · ${s.name}` }));
    case "departments": return tree.departments.map((d) => ({ value: d.id, label: `${d.code} · ${d.name}` }));
    case "programs": return tree.programs.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` }));
    case "sections": return tree.sections.map((s) => ({ value: s.id, label: sectionOptionLabel(tree, s) }));
    case "semesters": return tree.semesters.map((m) => ({ value: m.id, label: `${m.name} · ${dept(m.departmentId)}` }));
  }
};

const HIERARCHY_METRICS = ["schools", "departments", "programs", "sections"] as const;

function overviewMetrics(o: StructureOverview): Metric[] {
  const entity = (k: (typeof HIERARCHY_METRICS)[number]): Metric => {
    const { total, active } = o.counts[k];
    return { key: k, label: `${KIND_LABEL[k]}s`, total, active, href: `/admin/structure?tab=hierarchy&kind=${k}`, note: total === 0 ? "none yet" : active === total ? "all active" : `${total - active} inactive`, warn: total === 0 };
  };
  const sem = o.counts.semesters;
  return [
    ...HIERARCHY_METRICS.map(entity),
    { key: "students", label: "Students placed", total: o.coverage.studentsPlaced, href: "/admin/structure?tab=relationships", note: `of ${o.coverage.students.toLocaleString()}`, warn: o.coverage.students > o.coverage.studentsPlaced },
    { key: "semesters", label: "Semesters", total: sem.total, active: sem.active, href: "/admin/structure?tab=periods", note: sem.total === 0 ? "none defined" : "definitions", warn: sem.total === 0 },
    // Academic years are derived from calendars and offerings, so they have no active count.
    { key: "years", label: "Academic years", total: o.years.length, href: "/admin/structure?tab=periods", note: o.years.length === 0 ? "none yet" : "from calendars", warn: o.years.length === 0 },
  ];
}

async function loadOverview(actor: Awaited<ReturnType<typeof requireModulePage>>, create: boolean) {
  const [o, history, calendarCreate, calendarEdit, calendarView] = await Promise.all([
    getStructureOverview(actor),
    listStructureHistory(actor, 6),
    canAccessModule(actor, "academic-operations", "CREATE"),
    canAccessModule(actor, "academic-operations", "EDIT"),
    canAccessModule(actor, "academic-operations", "VIEW"),
  ]);
  const can: OverviewCan = { create, calendarCreate: calendarCreate && calendarEdit, calendarView };
  return { o, history, can };
}

export default async function StructurePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("institution-structure", "VIEW");
  const sp = await searchParams;
  const tab: Tab = TABS.find(([t]) => t === sp.tab)?.[0] ?? "overview";
  const [tree, create, edit, manage] = await Promise.all([
    tab === "overview" || tab === "relationships" ? Promise.resolve(emptyTree()) : getStructureTree(actor),
    canAccessModule(actor, "institution-structure", "CREATE"),
    canAccessModule(actor, "institution-structure", "EDIT"),
    canAccessModule(actor, "institution-structure", "MANAGE"),
  ]);
  const can = { create, edit, manage };
  const kindParam = sp.kind && isStructureKind(sp.kind) ? sp.kind : undefined;

  const overview = tab === "overview" ? await loadOverview(actor, create) : null;

  const body = await (async () => {
    switch (tab) {
      case "overview": {
        if (!overview) return null;
        const { o, history } = overview;
        return (
          <div className="space-y-4">
            <StructureSummary metrics={overviewMetrics(o)} issueCount={o.hierarchy.issueCount} />
            <div className="grid items-start gap-4 xl:grid-cols-5">
              <div className="xl:col-span-3"><UnitsPreview data={o.hierarchy} /></div>
              <Panel className="xl:col-span-2"><ConfigHealth items={o.health} /></Panel>
            </div>
            <RecentActivity entries={history} />
          </div>
        );
      }
      case "relationships": {
        const { tree: full, hierarchy } = await getStructureHierarchy(actor);
        return <RelationshipExplorer data={hierarchy} tree={full} can={can} />;
      }
      case "hierarchy":
        return <StructureManager key={`${kindParam}-${sp.new}`} tree={tree} can={can} kinds={HIERARCHY_KINDS} initialKind={kindParam} openCreate={sp.new === "1"} />;
      case "periods": {
        const [years, calendarCreate, calendarEdit] = await Promise.all([
          listAcademicYears(actor),
          canAccessModule(actor, "academic-operations", "CREATE"),
          canAccessModule(actor, "academic-operations", "EDIT"),
        ]);
        const canCreateCalendar = calendarCreate && calendarEdit;
        const newCalendarHref = "/academic-operations/calendar?new=1";
        const definitions = tree.semesters.length;
        const noYearDescription = `${definitions > 0 ? `You have ${definitions} semester definition(s). They are not active periods yet.` : "Define the semesters above first."} An academic year is created by saving the first semester calendar for one of them.${canCreateCalendar ? "" : " Creating a semester calendar needs Academic Calendar permissions."}`;
        return (
          <div className="space-y-6">
            <StructureManager tree={tree} can={can} kinds={["semesters"]} />
            <section className="space-y-2" aria-label="Academic years">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">Academic years in use</h2>
                {years.length > 0 && canCreateCalendar && <Button size="sm" asChild><Link href={newCalendarHref}><Plus /> New semester calendar</Link></Button>}
              </div>
              <p className="text-xs text-muted-foreground">Academic years are labels carried by semester calendars and subject offerings, not a separate hierarchy level.</p>
              {years.length === 0 ? (
                <EmptyState
                  icon={Network}
                  title="No academic year yet"
                  description={noYearDescription}
                  action={canCreateCalendar ? <Button asChild><Link href={newCalendarHref}><Plus /> Create academic year</Link></Button> : undefined}
                />
              ) : (
                <div className="rounded-lg border">
                  <Table>
                    <TableHeader><TableRow><TableHead>Academic year</TableHead><TableHead className="text-right">Semester calendars</TableHead><TableHead className="text-right">Dated offerings</TableHead></TableRow></TableHeader>
                    <TableBody>{years.map((y) => <TableRow key={y.academicYear}><TableCell className="font-medium">{y.academicYear}</TableCell><TableCell className="text-right tabular-nums">{y.calendars}</TableCell><TableCell className="text-right tabular-nums">{y.offerings}</TableCell></TableRow>)}</TableBody>
                  </Table>
                </div>
              )}
            </section>
            <AcademicPeriodsGuide />
          </div>
        );
      }
      case "references": {
        const kind = kindParam ?? "departments";
        const options = entityOptions(tree, kind);
        const id = options.find((o) => o.value === sp.id)?.value;
        return (
          <div className="space-y-3">
            <UrlFilters searchLabel={null} filters={[
              { key: "kind", label: "Entity type", all: "Departments", options: REFERENCE_KINDS.filter((k) => k !== "departments").map((k) => ({ value: k, label: `${KIND_LABEL[k]}s` })) },
              { key: "id", label: "Entity", all: `Choose a ${KIND_LABEL[kind].toLowerCase()}`, options, width: "w-72" },
            ]} />
            {id ? (
              <>
                <h2 className="text-sm font-semibold">{options.find((o) => o.value === id)?.label}</h2>
                <EntityReferences groups={(await getStructureReferences(actor, kind, id)).groups} />
              </>
            ) : <EmptyState icon={Network} title="Choose an entity" description="Pick a type and an entity to see its parents, children, students and subjects." />}
          </div>
        );
      }
      case "history":
        return <HistoryPanel entries={await listStructureHistory(actor)} />;
    }
  })();

  return (
    <div className="space-y-4">
      <PageHeader
        title="Institutional Structure"
        description="Schools, departments, programs and sections, with the academic periods they run in. A section belongs to one program and one admission year. Every dropdown in Student 360 reads from here."
        breadcrumbs={[{ label: "Administration" }, { label: "Institutional Structure" }]}
        actions={<div className="flex items-center gap-2">{overview && <QuickActions can={overview.can} />}<HelpHint to="structureOverview" /></div>}
      />
      <SectionTabs label="Institutional Structure sections" tabs={TABS.map(([t, label]) => ({ href: `/admin/structure?tab=${t}`, label, active: t === tab }))} />
      {body}
    </div>
  );
}
