import type { Metadata } from "next";
import Link from "next/link";
import { AuditFilters } from "@/components/admin/audit-filters";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime } from "@/lib/utils";
import { requireModulePage } from "@/modules/access";
import { auditQuerySchema, listAuditLogs } from "@/modules/audit";
import { AUDIT_ACTION_LABELS, type AuditAction } from "@/modules/audit/shared";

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
  const { items, total } = await listAuditLogs(actor, query);
  const pages = Math.max(Math.ceil(total / query.pageSize), 1);

  const link = (page: number) => {
    const p = new URLSearchParams();
    if (query.q) p.set("q", query.q);
    if (query.action) p.set("action", query.action);
    p.set("page", String(page));
    return `/admin/audit-logs?${p.toString()}`;
  };

  return (
    <>
      <PageHeader
        title="Audit logs"
        description="Read-only history of sign-ins and administrative changes. Secrets are never recorded."
        breadcrumbs={[{ label: "Administration" }, { label: "Audit logs" }]}
      />
      <AuditFilters />
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Time</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>Actor</TableHead>
              <TableHead>Target</TableHead>
              <TableHead>Summary</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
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
                  <TableCell className="max-w-48 truncate">{e.targetLabel ?? "—"}</TableCell>
                  <TableCell className="max-w-md truncate text-muted-foreground">{e.summary}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">
          {total} entr{total === 1 ? "y" : "ies"} · page {query.page} of {pages}
        </span>
        <div className="flex gap-2">
          <Button asChild variant="outline" size="sm" disabled={query.page <= 1}>
            <Link href={link(Math.max(query.page - 1, 1))} aria-disabled={query.page <= 1}>Previous</Link>
          </Button>
          <Button asChild variant="outline" size="sm" disabled={query.page >= pages}>
            <Link href={link(Math.min(query.page + 1, pages))} aria-disabled={query.page >= pages}>Next</Link>
          </Button>
        </div>
      </div>
    </>
  );
}
