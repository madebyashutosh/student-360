import Link from "next/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/utils";
import type { RecognitionView } from "@/modules/recognition/shared";
import { RecognitionStatusBadge, StudentLink } from "./recognition-ui";

/** The recognition directory table. A status column appears only when some row is withdrawn. */
export function RecognitionTable({ items }: { items: RecognitionView[] }) {
  const showStatus = items.some((r) => r.status !== "ACTIVE");
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Student</TableHead>
          <TableHead className="hidden lg:table-cell">Department</TableHead>
          <TableHead className="hidden xl:table-cell">Batch</TableHead>
          <TableHead>Recognition</TableHead>
          <TableHead className="hidden md:table-cell">Category</TableHead>
          <TableHead className="hidden md:table-cell">Badge</TableHead>
          <TableHead className="hidden sm:table-cell">Date</TableHead>
          {showStatus && <TableHead>Status</TableHead>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((r) => (
          <TableRow key={r.id}>
            <TableCell className="max-w-52"><StudentLink student={r.student} /></TableCell>
            <TableCell className="hidden max-w-40 truncate lg:table-cell">{r.student.department ?? "—"}</TableCell>
            <TableCell className="hidden xl:table-cell">{r.student.admissionYear}</TableCell>
            <TableCell className="max-w-56"><Link href={`/recognition/records/${r.id}`} className="block truncate font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring">{r.title}</Link></TableCell>
            <TableCell className="hidden max-w-48 truncate md:table-cell">{r.category.name}</TableCell>
            <TableCell className="hidden max-w-40 truncate md:table-cell">{r.badge?.name ?? "—"}</TableCell>
            <TableCell className="hidden whitespace-nowrap sm:table-cell">{formatDate(r.recognitionDate)}</TableCell>
            {showStatus && <TableCell><RecognitionStatusBadge status={r.status} /></TableCell>}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
