import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/utils";
import type { CaseSummary } from "@/modules/conduct/shared";
import { CaseLink, CaseStatusBadge, StudentCell } from "./conduct-ui";

/** The confidential case directory. Reporter-level rows show the workflow state only. */
export function CaseTable({ items }: { items: CaseSummary[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Case ID</TableHead>
          <TableHead>Student</TableHead>
          <TableHead className="hidden lg:table-cell">Department</TableHead>
          <TableHead className="hidden md:table-cell">Category</TableHead>
          <TableHead className="hidden sm:table-cell">Incident date</TableHead>
          <TableHead className="hidden xl:table-cell">Reported by</TableHead>
          <TableHead className="hidden xl:table-cell">Reviewer</TableHead>
          <TableHead>Status</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((c) => (
          <TableRow key={c.id}>
            <TableCell className="whitespace-nowrap"><CaseLink id={c.id} caseNumber={c.caseNumber} /></TableCell>
            <TableCell className="max-w-52"><StudentCell student={c.student} /></TableCell>
            <TableCell className="hidden max-w-40 truncate lg:table-cell">{c.student.department ?? "—"}</TableCell>
            <TableCell className="hidden max-w-44 truncate md:table-cell">{c.category.name}</TableCell>
            <TableCell className="hidden whitespace-nowrap sm:table-cell">{formatDate(c.incidentDate)}</TableCell>
            <TableCell className="hidden max-w-36 truncate xl:table-cell">{c.reportedBy?.name ?? "—"}</TableCell>
            <TableCell className="hidden max-w-36 truncate xl:table-cell">{c.reviewer?.name ?? "Unassigned"}</TableCell>
            <TableCell><CaseStatusBadge status={c.status} /></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
