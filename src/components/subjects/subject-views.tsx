import { Layers, Library, ListChecks } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/shared/empty-state";
import { Pager } from "@/components/shared/pager";
import { StatusBadge } from "@/components/shared/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/utils";
import type { Page } from "@/modules/institution/shared";
import type { DuplicateGroup, SubjectOverview } from "@/modules/subjects";
import {
  CATEGORY_LABELS, OFFERING_STATUS_LABELS, PLAN_STATUS_LABELS,
  type LecturePlanStatus, type OfferingRow, type PlanListRow, type SubjectRow, type VersionRow,
} from "@/modules/subjects/shared";
import { OfferingRowActions, SubjectFormDialog, EditIconButton, type StructureOptions } from "./subject-actions";

const planTone = { DRAFT: "pending", PUBLISHED: "success", ARCHIVED: "neutral" } as const satisfies Record<LecturePlanStatus, "pending" | "success" | "neutral">;
export const PlanBadge = ({ status }: { status: LecturePlanStatus }) => <StatusBadge status={planTone[status]}>{PLAN_STATUS_LABELS[status]}</StatusBadge>;

type Params = Record<string, string | undefined>;

export function OverviewPanel({ overview, duplicates }: { overview: SubjectOverview; duplicates: DuplicateGroup[] }) {
  const items = [
    { label: "Active subjects", value: overview.subjects.active, href: "/subjects?tab=catalogue" },
    { label: "Archived subjects", value: overview.subjects.archived, href: "/subjects?tab=catalogue&status=archived" },
    { label: "Active offerings", value: overview.activeOfferings, href: "/subjects?tab=offerings" },
    { label: "Draft lecture plans", value: overview.draftPlans, href: "/subjects?tab=plans&status=DRAFT" },
  ];
  const attention = [
    { n: overview.withoutOffering, text: "active subject(s) have no active offering, so they cannot be used for attendance or allocation.", href: "/subjects?tab=catalogue" },
    { n: overview.withoutPublishedPlan, text: "active subject(s) have no published lecture plan.", href: "/subjects?tab=plans" },
    { n: overview.duplicateGroups, text: "possible duplicate group(s) share a code or name. They are never merged automatically.", href: "#duplicates" },
  ].filter((a) => a.n > 0);
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border lg:grid-cols-4">
        {items.map((i) => (
          <Link key={i.label} href={i.href} className="bg-card px-4 py-3 outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring">
            <dt className="text-xs text-muted-foreground">{i.label}</dt>
            <dd className="text-lg font-semibold tabular-nums">{i.value}</dd>
          </Link>
        ))}
      </dl>
      <section className="rounded-lg border bg-card" aria-labelledby="attention">
        <h2 id="attention" className="border-b px-4 py-2 text-sm font-semibold">Needs attention</h2>
        {attention.length === 0 ? <p className="px-4 py-4 text-sm text-muted-foreground">Nothing needs attention.</p> : (
          <ul className="divide-y text-sm">
            {attention.map((a) => <li key={a.text} className="px-4 py-2.5"><Link href={a.href} className="text-informational hover:underline"><span className="font-semibold tabular-nums">{a.n}</span> {a.text}</Link></li>)}
          </ul>
        )}
      </section>
      {duplicates.length > 0 && (
        <section id="duplicates" className="rounded-lg border bg-card" aria-labelledby="dups">
          <h2 id="dups" className="border-b px-4 py-2 text-sm font-semibold">Possible duplicates</h2>
          <ul className="divide-y text-sm">
            {duplicates.slice(0, 20).map((g, i) => (
              <li key={i} className="space-y-1 px-4 py-2.5">
                <p className="text-xs text-muted-foreground">Same {g.reason}</p>
                <p className="flex flex-wrap gap-x-4 gap-y-1">{g.subjects.map((s) => <Link key={s.id} href={`/subjects/${s.id}`} className="text-informational hover:underline">{s.code} · {s.name} ({s.departmentName}{s.isActive ? "" : ", archived"})</Link>)}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export function CatalogueTable({ page, params, can, departments, subjectOptions }: { page: Page<SubjectRow>; params: Params; can: { write: boolean }; departments: StructureOptions["departments"]; subjectOptions: { id: string; code: string; name: string }[] }) {
  if (page.items.length === 0) return <EmptyState icon={Library} title={params.q || params.departmentId || params.category ? "No subjects match the filters" : "No subjects yet"} description="Subjects are defined once and reused by every offering." />;
  return (
    <div className="rounded-lg border">
      <Table>
        <TableHeader><TableRow><TableHead>Code</TableHead><TableHead>Name</TableHead><TableHead>Category</TableHead><TableHead>Home department</TableHead><TableHead className="text-right">Credits</TableHead><TableHead className="text-right">Offerings</TableHead><TableHead>Published plan</TableHead><TableHead>Status</TableHead><TableHead className="w-12"><span className="sr-only">Actions</span></TableHead></TableRow></TableHeader>
        <TableBody>
          {page.items.map((s) => (
            <TableRow key={s.id}>
              <TableCell className="font-mono text-xs">{s.code}</TableCell>
              <TableCell className="max-w-64 truncate"><Link href={`/subjects/${s.id}`} className="font-medium hover:underline">{s.name}</Link></TableCell>
              <TableCell>{CATEGORY_LABELS[s.category]}</TableCell>
              <TableCell className="max-w-48 truncate">{s.departmentName}</TableCell>
              <TableCell className="text-right tabular-nums">{s.credits}</TableCell>
              <TableCell className="text-right tabular-nums">{s.activeOfferings}</TableCell>
              <TableCell>{s.publishedVersion ? `Version ${s.publishedVersion}` : "—"}</TableCell>
              <TableCell>{s.isActive ? <StatusBadge status="success">Active</StatusBadge> : <StatusBadge status="neutral">Archived</StatusBadge>}</TableCell>
              <TableCell>{can.write && s.isActive && <SubjectFormDialog subject={s} departments={departments} subjects={subjectOptions} trigger={<EditIconButton code={s.code} />} />}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Pager page={page.page} pageCount={page.pageCount} total={page.total} pathname="/subjects" params={{ ...params, tab: "catalogue" }} />
    </div>
  );
}

export function OfferingsTable({ page, params, pathname, canWrite, showSubject = true }: { page: Page<OfferingRow>; params: Params; pathname: string; canWrite: boolean; showSubject?: boolean }) {
  if (page.items.length === 0) return <EmptyState icon={Layers} title="No offerings" description="An offering links a subject to a department, semester and, optionally, a program, or section." />;
  return (
    <div className="rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            {showSubject && <TableHead>Subject</TableHead>}
            <TableHead>Department</TableHead><TableHead>Program</TableHead><TableHead>Admission year / section</TableHead><TableHead className="text-right">Semester</TableHead><TableHead>Academic year</TableHead><TableHead>Status</TableHead>
            {canWrite && <TableHead className="w-12"><span className="sr-only">Actions</span></TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {page.items.map((o) => (
            <TableRow key={o.id}>
              {showSubject && <TableCell className="max-w-64 truncate"><Link href={`/subjects/${o.subjectId}?tab=offerings`} className="hover:underline"><span className="font-mono text-xs">{o.subjectCode}</span> {o.subjectName}</Link></TableCell>}
              <TableCell className="max-w-48 truncate">{o.departmentName}</TableCell>
              <TableCell>{o.programName ?? "All programs"}</TableCell>
              <TableCell>{[o.admissionYear ? `Admission ${o.admissionYear}` : null, o.sectionName ? `Section ${o.sectionName}` : null].filter(Boolean).join(" · ") || "All sections"}</TableCell>
              <TableCell className="text-right tabular-nums">{o.semester}</TableCell>
              <TableCell>{o.academicYear ?? "Any"}</TableCell>
              <TableCell>{o.status === "ACTIVE" ? <StatusBadge status="success">{OFFERING_STATUS_LABELS.ACTIVE}</StatusBadge> : <StatusBadge status="neutral">{OFFERING_STATUS_LABELS.ARCHIVED}</StatusBadge>}</TableCell>
              {canWrite && <TableCell><OfferingRowActions offering={o} /></TableCell>}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Pager page={page.page} pageCount={page.pageCount} total={page.total} pathname={pathname} params={params} />
    </div>
  );
}

export function PlansTable({ page, params }: { page: Page<PlanListRow>; params: Params }) {
  if (page.items.length === 0) return <EmptyState icon={ListChecks} title="No lecture plans" description="Open a subject and create its first lecture plan version." />;
  return (
    <div className="rounded-lg border">
      <Table>
        <TableHeader><TableRow><TableHead>Subject</TableHead><TableHead>Version</TableHead><TableHead>Title</TableHead><TableHead>Effective</TableHead><TableHead className="text-right">Topics</TableHead><TableHead className="text-right">Section plans</TableHead><TableHead>Status</TableHead><TableHead>Updated</TableHead></TableRow></TableHeader>
        <TableBody>
          {page.items.map((v) => (
            <TableRow key={v.id}>
              <TableCell className="max-w-56 truncate"><Link href={`/subjects/${v.subjectId}?tab=plans`} className="hover:underline"><span className="font-mono text-xs">{v.subjectCode}</span> {v.subjectName}</Link></TableCell>
              <TableCell><Link href={`/subjects/${v.subjectId}?tab=plans&version=${v.id}`} className="text-informational hover:underline">v{v.version}</Link></TableCell>
              <TableCell className="max-w-56 truncate">{v.title}</TableCell>
              <TableCell>{v.effectiveAcademicYear ?? "—"}</TableCell>
              <TableCell className="text-right tabular-nums">{v.topicCount}</TableCell>
              <TableCell className="text-right tabular-nums">{v.sectionPlans}</TableCell>
              <TableCell><PlanBadge status={v.status} /></TableCell>
              <TableCell>{formatDate(v.updatedAt)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Pager page={page.page} pageCount={page.pageCount} total={page.total} pathname="/subjects" params={{ ...params, tab: "plans" }} />
    </div>
  );
}

export function VersionHistoryTable({ versions, subjectId, selected }: { versions: VersionRow[]; subjectId: string; selected?: string }) {
  if (versions.length === 0) return <EmptyState icon={ListChecks} title="No lecture plan versions" description="Create the first version to start planning this subject." />;
  return (
    <div className="rounded-lg border">
      <Table>
        <TableHeader><TableRow><TableHead>Version</TableHead><TableHead>Title</TableHead><TableHead>Status</TableHead><TableHead>Effective</TableHead><TableHead className="text-right">Topics</TableHead><TableHead>Created</TableHead><TableHead>Published</TableHead><TableHead>Change summary</TableHead></TableRow></TableHeader>
        <TableBody>
          {versions.map((v) => (
            <TableRow key={v.id} data-state={v.id === selected ? "selected" : undefined}>
              <TableCell><Link href={`/subjects/${subjectId}?tab=plans&version=${v.id}`} className="font-medium text-informational hover:underline">v{v.version}</Link>{v.basedOnVersion ? <span className="ml-1 text-xs text-muted-foreground">from v{v.basedOnVersion}</span> : null}</TableCell>
              <TableCell className="max-w-48 truncate">{v.title}</TableCell>
              <TableCell><PlanBadge status={v.status} /></TableCell>
              <TableCell>{v.effectiveAcademicYear ?? "—"}</TableCell>
              <TableCell className="text-right tabular-nums">{v.topicCount}</TableCell>
              <TableCell className="whitespace-nowrap">{formatDate(v.createdAt)} · {v.createdBy}</TableCell>
              <TableCell className="whitespace-nowrap">{v.publishedAt ? `${formatDate(v.publishedAt)} · ${v.publishedBy ?? ""}` : "—"}</TableCell>
              <TableCell className="max-w-64 truncate">{v.changeSummary ?? "—"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
