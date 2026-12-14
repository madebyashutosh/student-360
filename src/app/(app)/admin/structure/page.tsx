import type { Metadata } from "next";
import Link from "next/link";
import { StructureManager } from "@/components/admin/structure/structure-manager";
import { HistoryPanel } from "@/components/shared/history-panel";
import { EmptyState } from "@/components/shared/empty-state";
import { EntityReferences } from "@/components/shared/entity-references";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { SectionTabs } from "@/components/shared/section-tabs";
import { StatusBadge } from "@/components/shared/status-badge";
import { UrlFilters } from "@/components/shared/url-filters";
import { Network } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { canAccessModule, requireModulePage } from "@/modules/access";
import { getStructureOverview, getStructureTree, listAcademicYears, listStructureHistory, type StructureKind, type StructureTree } from "@/modules/institution";
import { getStructureReferences, isStructureKind } from "@/modules/references";

export const metadata: Metadata = { title: "Institutional Structure · Student 360" };

const TABS = [
  ["overview", "Overview"],
  ["hierarchy", "Hierarchy"],
  ["periods", "Academic Periods"],
  ["relationships", "Relationships"],
  ["references", "References"],
  ["history", "History"],
] as const;
type Tab = (typeof TABS)[number][0];

const HIERARCHY_KINDS: StructureKind[] = ["schools", "departments", "programs", "batches", "divisions"];
const KIND_LABEL: Record<StructureKind, string> = { schools: "School", departments: "Department", programs: "Program", batches: "Batch", divisions: "Division", semesters: "Semester" };
const REFERENCE_KINDS: StructureKind[] = [...HIERARCHY_KINDS, "semesters"];

const entityOptions = (tree: StructureTree, kind: StructureKind) => {
  const dept = (id: string) => tree.departments.find((d) => d.id === id)?.code ?? "";
  switch (kind) {
    case "schools": return tree.schools.map((s) => ({ value: s.id, label: `${s.code} · ${s.name}` }));
    case "departments": return tree.departments.map((d) => ({ value: d.id, label: `${d.code} · ${d.name}` }));
    case "programs": return tree.programs.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` }));
    case "batches": return tree.batches.map((b) => ({ value: b.id, label: `${b.name} · ${dept(b.departmentId)}` }));
    case "divisions": return tree.divisions.map((d) => ({ value: d.id, label: `${d.name} · ${tree.batches.find((b) => b.id === d.batchId)?.name ?? ""}` }));
    case "semesters": return tree.semesters.map((m) => ({ value: m.id, label: `${m.name} · ${dept(m.departmentId)}` }));
  }
};

const refHref = (kind: StructureKind, id: string) => `/admin/structure?tab=references&kind=${kind}&id=${id}`;

function Node({ label, kind, id, active, children }: { label: string; kind: StructureKind; id: string; active: boolean; children?: React.ReactNode }) {
  const row = (
    <span className="flex min-w-0 flex-1 items-center gap-2">
      <span className="text-xs text-muted-foreground">{KIND_LABEL[kind]}</span>
      <span className="truncate font-medium">{label}</span>
      {!active && <StatusBadge status="neutral">Inactive</StatusBadge>}
      <Link href={refHref(kind, id)} className="ml-auto shrink-0 text-xs text-informational hover:underline">References</Link>
    </span>
  );
  if (!children) return <li className="flex items-center py-1.5 pl-5 text-sm">{row}</li>;
  return (
    <li>
      <details className="group" open>
        <summary className="flex cursor-pointer list-none items-center gap-1 py-1.5 text-sm focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          <span aria-hidden className="w-4 text-muted-foreground transition-transform group-open:rotate-90">›</span>
          {row}
        </summary>
        <ul className="ml-2 border-l pl-3">{children}</ul>
      </details>
    </li>
  );
}

function Relationships({ tree }: { tree: StructureTree }) {
  const batchNode = (b: StructureTree["batches"][number]) => {
    const divs = tree.divisions.filter((d) => d.batchId === b.id);
    return (
      <Node key={b.id} label={`${b.name} (${b.admissionYear})`} kind="batches" id={b.id} active={b.isActive}>
        {divs.length ? divs.map((d) => <Node key={d.id} label={d.name} kind="divisions" id={d.id} active={d.isActive} />) : undefined}
      </Node>
    );
  };
  const deptNode = (d: StructureTree["departments"][number]) => {
    const programs = tree.programs.filter((p) => p.departmentId === d.id);
    const batches = tree.batches.filter((b) => b.departmentId === d.id);
    const loose = batches.filter((b) => !b.programId);
    const kids = [
      ...programs.map((p) => {
        const pb = batches.filter((b) => b.programId === p.id);
        return <Node key={p.id} label={p.name} kind="programs" id={p.id} active={p.isActive}>{pb.length ? pb.map(batchNode) : undefined}</Node>;
      }),
      ...loose.map(batchNode),
    ];
    return <Node key={d.id} label={d.name} kind="departments" id={d.id} active={d.isActive}>{kids.length ? kids : undefined}</Node>;
  };
  const unassigned = tree.departments.filter((d) => !d.schoolId);
  if (tree.schools.length === 0 && tree.departments.length === 0) return <EmptyState icon={Network} title="No structure yet" description="Create a school or department on the Hierarchy tab." />;
  return (
    <section className="rounded-lg border bg-card p-3" aria-label="Institutional hierarchy">
      <ul>
        {tree.schools.map((s) => {
          const depts = tree.departments.filter((d) => d.schoolId === s.id);
          return <Node key={s.id} label={s.name} kind="schools" id={s.id} active={s.isActive}>{depts.length ? depts.map(deptNode) : undefined}</Node>;
        })}
        {unassigned.length > 0 && (
          <li>
            <p className="py-1.5 text-xs text-muted-foreground">Departments without a school</p>
            <ul className="ml-2 border-l pl-3">{unassigned.map(deptNode)}</ul>
          </li>
        )}
      </ul>
    </section>
  );
}

export default async function StructurePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("institution-structure", "VIEW");
  const sp = await searchParams;
  const tab: Tab = TABS.find(([t]) => t === sp.tab)?.[0] ?? "overview";
  const [tree, create, edit, manage] = await Promise.all([
    getStructureTree(actor),
    canAccessModule(actor, "institution-structure", "CREATE"),
    canAccessModule(actor, "institution-structure", "EDIT"),
    canAccessModule(actor, "institution-structure", "MANAGE"),
  ]);
  const can = { create, edit, manage };
  const kindParam = sp.kind && isStructureKind(sp.kind) ? sp.kind : undefined;

  const body = await (async () => {
    switch (tab) {
      case "overview": {
        const o = await getStructureOverview(actor);
        return (
          <div className="space-y-4">
            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-3 lg:grid-cols-6">
              {REFERENCE_KINDS.map((k) => (
                <Link key={k} href={`/admin/structure?tab=${k === "semesters" ? "periods" : "hierarchy"}&kind=${k}`} className="bg-card px-4 py-3 outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring">
                  <dt className="text-xs text-muted-foreground">{KIND_LABEL[k]}s</dt>
                  <dd className="text-lg font-semibold tabular-nums">{o.counts[k].active}<span className="ml-1 text-xs font-normal text-muted-foreground">of {o.counts[k].total} active</span></dd>
                </Link>
              ))}
            </dl>
            <section className="rounded-lg border bg-card" aria-labelledby="gaps">
              <h2 id="gaps" className="border-b px-4 py-2 text-sm font-semibold">Needs attention</h2>
              {o.gaps.length === 0 ? <p className="px-4 py-4 text-sm text-muted-foreground">The structure is complete.</p> : (
                <ul className="divide-y text-sm">{o.gaps.map((g) => <li key={g.label} className="px-4 py-2.5"><Link href={g.href} className="text-informational hover:underline"><span className="font-semibold tabular-nums">{g.count}</span> {g.label}</Link></li>)}</ul>
              )}
            </section>
            <p className="text-sm text-muted-foreground">{o.students.toLocaleString()} student profile(s) and {o.activeOfferings.toLocaleString()} active subject offering(s) are placed within this structure.</p>
          </div>
        );
      }
      case "hierarchy":
        return <StructureManager key={kindParam} tree={tree} can={can} kinds={HIERARCHY_KINDS} initialKind={kindParam} />;
      case "periods": {
        const years = await listAcademicYears(actor);
        return (
          <div className="space-y-6">
            <StructureManager tree={tree} can={can} kinds={["semesters"]} />
            <section className="space-y-2" aria-label="Academic years">
              <h2 className="text-sm font-semibold">Academic years in use</h2>
              <p className="text-xs text-muted-foreground">Academic years are labels carried by semester calendars and subject offerings, not a separate hierarchy level.</p>
              {years.length === 0 ? <EmptyState icon={Network} title="No academic year in use yet" description="Years appear once a semester calendar or a dated subject offering is created." /> : (
                <div className="rounded-lg border">
                  <Table>
                    <TableHeader><TableRow><TableHead>Academic year</TableHead><TableHead className="text-right">Semester calendars</TableHead><TableHead className="text-right">Dated offerings</TableHead></TableRow></TableHeader>
                    <TableBody>{years.map((y) => <TableRow key={y.academicYear}><TableCell className="font-medium">{y.academicYear}</TableCell><TableCell className="text-right tabular-nums">{y.calendars}</TableCell><TableCell className="text-right tabular-nums">{y.offerings}</TableCell></TableRow>)}</TableBody>
                  </Table>
                </div>
              )}
            </section>
          </div>
        );
      }
      case "relationships":
        return <Relationships tree={tree} />;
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
        description="Schools, departments, programs, batches and divisions, with the academic periods they run in. Every dropdown in Student 360 reads from here."
        breadcrumbs={[{ label: "Administration" }, { label: "Institutional Structure" }]}
        actions={<HelpHint to="structureOverview" />}
      />
      <SectionTabs label="Institutional Structure sections" tabs={TABS.map(([t, label]) => ({ href: `/admin/structure?tab=${t}`, label, active: t === tab }))} />
      {body}
    </div>
  );
}
