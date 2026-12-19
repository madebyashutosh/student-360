import Link from "next/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { PlacementView } from "@/modules/placements/shared";
import { PlacementStatusBadge, StudentLink, VerificationBadge, formatCtc } from "./placements-ui";

/** One table for the placed-students list. The package column exists only when the viewer may see packages. */
export function PlacementTable({ items, showPackage = false }: { items: PlacementView[]; showPackage?: boolean }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Student</TableHead>
          <TableHead className="hidden lg:table-cell">Department</TableHead>
          <TableHead className="hidden xl:table-cell">Batch</TableHead>
          <TableHead>Company</TableHead>
          <TableHead className="hidden md:table-cell">Designation</TableHead>
          <TableHead>Placement status</TableHead>
          <TableHead className="hidden sm:table-cell">Offer year</TableHead>
          {showPackage && <TableHead className="hidden xl:table-cell">Package</TableHead>}
          <TableHead>Verification</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((p) => (
          <TableRow key={p.id}>
            <TableCell className="max-w-52"><StudentLink student={p.student} /></TableCell>
            <TableCell className="hidden max-w-40 truncate lg:table-cell">{p.student.department ?? "—"}</TableCell>
            <TableCell className="hidden xl:table-cell">{p.student.admissionYear}</TableCell>
            <TableCell className="max-w-48">
              <Link href={`/placements/records/${p.id}`} className="block truncate font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring">{p.companyName}</Link>
            </TableCell>
            <TableCell className="hidden max-w-48 truncate md:table-cell">{p.designation}</TableCell>
            <TableCell><PlacementStatusBadge status={p.status} /></TableCell>
            <TableCell className="hidden sm:table-cell">{p.offerYear}</TableCell>
            {showPackage && <TableCell className="hidden whitespace-nowrap xl:table-cell">{formatCtc(p.ctcLpa)}</TableCell>}
            <TableCell><VerificationBadge status={p.verificationStatus} /></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
