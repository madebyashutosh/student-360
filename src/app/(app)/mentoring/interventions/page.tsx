import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardList } from "lucide-react";
import { InterventionDialog } from "@/components/mentoring/intervention-dialogs";
import { InterventionStatusBadge, PriorityBadge, StudentCell } from "@/components/mentoring/mentoring-ui";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Pager } from "@/components/shared/pager";
import { UrlFilters } from "@/components/shared/url-filters";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/utils";
import { canAccessModule, requireModulePage } from "@/modules/access";
import {
  CATEGORY_LABELS,
  INTERVENTION_CATEGORIES,
  INTERVENTION_PRIORITIES,
  INTERVENTION_STATUSES,
  PRIORITY_LABELS,
  STATUS_LABELS,
  getMentoringOptions,
  holdsPermission,
  interventionListSchema,
  listInterventions,
} from "@/modules/mentoring";

export const metadata: Metadata = { title: "Support Interventions · Student 360" };

export default async function InterventionsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("mentoring", "VIEW");
  const raw = await searchParams;
  const reads = holdsPermission(actor, "mentoring:read");
  const [list, canCreate, options] = await Promise.all([
    listInterventions(actor, interventionListSchema.parse(raw)),
    canAccessModule(actor, "mentoring", "CREATE"),
    reads ? getMentoringOptions(actor) : Promise.resolve(null),
  ]);
  const writes = holdsPermission(actor, "mentoring:write");
  const canRefer = !writes && holdsPermission(actor, "mentoring:refer");

  return (
    <>
      <PageHeader
        title="Support interventions"
        description={reads ? "Structured support for students who need extra help, with status history." : "Students you have referred for support. Referrals are picked up by the student's mentor."}
        breadcrumbs={[{ label: "Mentoring & Support", href: reads ? "/mentoring" : undefined }, { label: "Support interventions" }]}
        actions={canCreate && (writes || canRefer) ? (
          <InterventionDialog
            canConfidential={writes && holdsPermission(actor, "mentoring:confidential")}
            responsible={writes ? options?.responsible : undefined}
            studentScope={writes ? "mentoring" : "students"}
          />
        ) : undefined}
      />
      <UrlFilters
        searchLabel="Search student or reason"
        filters={[
          { key: "scope", label: "Scope", all: "Active interventions", options: [{ value: "all", label: "Including resolved and closed" }], width: "w-56" },
          { key: "status", label: "Status", all: "Any status", options: INTERVENTION_STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] })), width: "w-44" },
          { key: "category", label: "Category", all: "Any category", options: INTERVENTION_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c] })), width: "w-52" },
          { key: "priority", label: "Priority", all: "Any priority", options: INTERVENTION_PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABELS[p] })), width: "w-36" },
        ]}
      />
      {list.total === 0 ? (
        <EmptyState icon={ClipboardList} title="No interventions" description={raw.q || raw.status || raw.category || raw.priority ? "No interventions match these filters." : "Interventions you can see appear here."} />
      ) : (
        <div className="rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Student</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead className="hidden md:table-cell">Category</TableHead>
                <TableHead>Priority</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden lg:table-cell">Responsible</TableHead>
                <TableHead className="hidden sm:table-cell">Created</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.items.map((i) => (
                <TableRow key={i.id}>
                  <TableCell className="max-w-48"><StudentCell student={i.student} /></TableCell>
                  <TableCell className="max-w-64"><Link href={`/mentoring/interventions/${i.id}`} className="block truncate font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring">{i.reason}</Link></TableCell>
                  <TableCell className="hidden md:table-cell">{CATEGORY_LABELS[i.category]}</TableCell>
                  <TableCell><PriorityBadge priority={i.priority} /></TableCell>
                  <TableCell><InterventionStatusBadge status={i.status} /></TableCell>
                  <TableCell className="hidden lg:table-cell">{i.responsible.name}</TableCell>
                  <TableCell className="hidden whitespace-nowrap text-muted-foreground sm:table-cell">{formatDate(i.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Pager page={list.page} pageCount={list.pageCount} total={list.total} pathname="/mentoring/interventions" params={raw} />
        </div>
      )}
    </>
  );
}
