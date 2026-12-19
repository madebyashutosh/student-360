import type { Metadata } from "next";
import { ArrowDown, ArrowUp } from "lucide-react";
import Link from "next/link";
import { AuditFilters } from "@/components/admin/audit-filters";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { AuditPagination } from "@/components/admin/audit-pagination";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime } from "@/lib/utils";
import { requireModulePage } from "@/modules/access";
import { auditQuerySchema, listAuditLogs } from "@/modules/audit";
import { AUDIT_ACTION_LABELS, AUDIT_RESTRICTED_TARGETS, AUDIT_TARGET_LABELS, type AuditAction, type AuditTargetType } from "@/modules/audit/shared";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Audit logs · Student 360" };

export default async function AuditLogsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const actor = await requireModulePage("audit-logs", "VIEW");
  const raw = await searchParams;
  const parsed = auditQuerySchema.safeParse({ ...raw, pageSize: 25 });
  const query = parsed.success ? parsed.data : auditQuerySchema.parse({ pageSize: 25 });
  const { items, total, paging } = await listAuditLogs(actor, query);

  const href = (overrides: { page?: number; order?: "asc" | "desc" }) => {
    const p = new URLSearchParams();
    if (query.q) p.set("q", query.q);
    for (const key of ["action", "targetType", "actor", "targetId"] as const) if (query[key]) p.set(key, query[key]);
    for (const key of ["from", "to"] as const) if (raw[key]) p.set(key, raw[key]);
    const order = overrides.order ?? query.order;
    if (order !== "desc") p.set("order", order);
    const page = overrides.page ?? paging.page;
    if (page > 1) p.set("page", String(page));
    const qs = p.toString();
    return qs ? `/admin/audit-logs?${qs}` : "/admin/audit-logs";
  };
  const nextOrder = query.order === "desc" ? "asc" : "desc";
  const SortIcon = query.order === "desc" ? ArrowDown : ArrowUp;

  return (
    <>
      <PageHeader
        title="Audit logs"
        description="Read-only, append-only history of sign-ins, record changes, verification decisions and sensitive access. Secrets and confidential content are never recorded, and viewing this log is itself recorded."
        breadcrumbs={[{ label: "Administration" }, { label: "Audit logs" }]}
        actions={<HelpHint to="auditLogs" />}
      />
      <AuditFilters hiddenTargets={can(actor, "audit:read") ? [] : AUDIT_RESTRICTED_TARGETS} />
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead aria-sort={query.order === "desc" ? "descending" : "ascending"}>
                <Link
                  href={href({ order: nextOrder, page: 1 })}
                  className="inline-flex items-center gap-1 hover:underline"
                  aria-label={`Time, sorted ${query.order === "desc" ? "newest" : "oldest"} first. Sort ${nextOrder === "desc" ? "newest" : "oldest"} first`}
                >
                  Time <SortIcon aria-hidden className="size-3" />
                </Link>
              </TableHead>
              <TableHead>Action</TableHead>
              <TableHead>Actor</TableHead>
              <TableHead>Module</TableHead>
              <TableHead>Record</TableHead>
              <TableHead>Summary</TableHead>
              <TableHead>Details</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                  No audit entries match.
                </TableCell>
              </TableRow>
            ) : (
              items.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(e.createdAt)}</TableCell>
                  <TableCell className="whitespace-nowrap font-medium">
                    {AUDIT_ACTION_LABELS[e.action as AuditAction] ?? e.action}
                  </TableCell>
                  <TableCell className="max-w-48 truncate">{e.actorLabel ?? "System"}</TableCell>
                  <TableCell className="whitespace-nowrap">{AUDIT_TARGET_LABELS[e.targetType as AuditTargetType] ?? e.targetType}</TableCell>
                  <TableCell className="max-w-48">
                    <span className="block truncate">{e.targetLabel ?? "—"}</span>
                    {e.targetId && <span className="block truncate font-mono text-xs text-muted-foreground" title={e.targetId}>{e.targetId}</span>}
                  </TableCell>
                  <TableCell className="max-w-md truncate text-muted-foreground" title={e.summary}>{e.summary}</TableCell>
                  <TableCell className="max-w-xs">
                    {e.changes ? (
                      <details>
                        <summary className="cursor-pointer text-xs text-informational focus-visible:ring-2 focus-visible:ring-ring">View</summary>
                        <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted p-2 font-mono text-xs">{JSON.stringify(e.changes, null, 2)}</pre>
                      </details>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
      <AuditPagination
        total={total}
        paging={paging}
        previousHref={href({ page: paging.page - 1 })}
        nextHref={href({ page: paging.page + 1 })}
      />
    </>
  );
}
