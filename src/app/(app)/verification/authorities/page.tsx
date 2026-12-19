import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireModulePage } from "@/modules/access";
import { getGovernanceOverview } from "@/modules/verification";

export const metadata: Metadata = { title: "Verification authorities · Student 360" };

const SCOPE_LABELS = { all: "All students", department: "Own department", assigned: "Assigned students", self: "Own records" } as const;

export default async function AuthoritiesPage() {
  const actor = await requireModulePage("module-management", "VIEW");
  const g = await getGovernanceOverview(actor);
  return (
    <>
      <PageHeader
        title="Verification authorities & rules"
        description="Who may verify each kind of record, how far that reaches, and the safeguards that cannot be switched off. Change who holds approval on the Access Control page."
        breadcrumbs={[{ label: "Governance" }, { label: "Verification" }, { label: "Authorities & rules" }]}
        actions={<Link href="/admin/access" className="text-sm text-informational hover:underline">Open Access Control</Link>}
      />
      {g.authorities.map((a) => (
        <section key={a.module} className="rounded-lg border bg-card">
          <h2 className="border-b px-4 py-2.5 text-sm font-semibold">{a.label}</h2>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Role</TableHead>
                  <TableHead>Verification reach</TableHead>
                  <TableHead>Approve action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {a.roles.map((r) => (
                  <TableRow key={r.role}>
                    <TableCell className="font-medium">{r.roleLabel}</TableCell>
                    <TableCell>{SCOPE_LABELS[r.scope]}</TableCell>
                    <TableCell>{r.approveEnabled ? <StatusBadge status="success">Enabled</StatusBadge> : <StatusBadge status="neutral">Not enabled</StatusBadge>}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <p className="border-t px-4 py-2.5 text-xs text-muted-foreground">
            Self-verification: {a.selfVerificationAllowed ? "permitted" : "not permitted"}. {a.selfVerificationNote}
          </p>
        </section>
      ))}
      <section className="rounded-lg border bg-card">
        <h2 className="border-b px-4 py-2.5 text-sm font-semibold">Fixed safeguards</h2>
        <ul className="list-disc space-y-1.5 p-4 pl-8 text-sm">
          {g.safeguards.map((s) => <li key={s}>{s}</li>)}
        </ul>
      </section>
    </>
  );
}
