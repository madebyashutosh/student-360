import { Layers, Library, ListChecks } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/shared/empty-state";
import { Pager } from "@/components/shared/pager";
import { StatusBadge } from "@/components/shared/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/utils";
import type { Page } from "@/modules/institution/shared";
import {
  CATEGORY_LABELS, OFFERING_STATUS_LABELS, PLAN_STATUS_LABELS,
  type LecturePlanStatus, type OfferingRow, type PlanListRow, type SubjectRow, type VersionRow,
} from "@/modules/subjects/shared";
import { OfferingRowActions, SubjectFormDialog, EditIconButton, type StructureOptions } from "./subject-actions";

const planTone = { DRAFT: "pending", PUBLISHED: "success", ARCHIVED: "neutral" } as const satisfies Record<LecturePlanStatus, "pending" | "success" | "neutral">;
export const PlanBadge = ({ status }: { status: LecturePlanStatus }) => <StatusBadge status={planTone[status]}>{PLAN_STATUS_LABELS[status]}</StatusBadge>;

type Params = Record<string, string | undefined>;

export function CatalogueTable({ page, params, can, departments, subjectOptions }: { page: Page<SubjectRow>; params: Params; can: { write: boolean }; departments: StructureOptions["departments"]; subjectOptions: { id: string; code: string; name: string }[] }) {
  if (page.items.length === 0) return <EmptyState icon={Library} title={params.q || params.departmentId || params.category || params.plan ? "No subjects match the filters" : "No subjects yet"} description="Subjects are defined once and reused by every offering." />;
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
