import Link from "next/link";
import { StatusBadge } from "@/components/shared/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/utils";
import { ACHIEVEMENT_CATEGORY_LABELS, ACHIEVEMENT_LEVEL_LABELS, type AchievementView } from "@/modules/events/shared";
import { DocCount, StudentLink, VerificationBadge } from "./events-ui";

/** One table for every achievement list: staff records, the verification queue and a student's own submissions. */
export function AchievementTable({ items, showStudent = true, showSource = true }: { items: AchievementView[]; showStudent?: boolean; showSource?: boolean }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Achievement</TableHead>
          {showStudent && <TableHead>Student</TableHead>}
          <TableHead className="hidden md:table-cell">Category</TableHead>
          <TableHead className="hidden lg:table-cell">Level</TableHead>
          <TableHead className="hidden sm:table-cell">Date</TableHead>
          {showSource && <TableHead className="hidden lg:table-cell">Source</TableHead>}
          <TableHead>Status</TableHead>
          <TableHead className="hidden lg:table-cell">Files</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((a) => (
          <TableRow key={a.id}>
            <TableCell className="max-w-64">
              <Link href={`/events/achievements/${a.id}`} className="block truncate font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring">{a.title}</Link>
              {a.position && <span className="block truncate text-xs text-muted-foreground">{a.position}</span>}
            </TableCell>
            {showStudent && <TableCell className="max-w-48"><StudentLink student={a.student} /></TableCell>}
            <TableCell className="hidden md:table-cell">{ACHIEVEMENT_CATEGORY_LABELS[a.category]}</TableCell>
            <TableCell className="hidden lg:table-cell">{ACHIEVEMENT_LEVEL_LABELS[a.level]}</TableCell>
            <TableCell className="hidden whitespace-nowrap sm:table-cell">{formatDate(a.achievementDate)}</TableCell>
            {showSource && <TableCell className="hidden lg:table-cell"><StatusBadge status={a.source === "STAFF" ? "info" : "neutral"}>{a.source === "STAFF" ? "Staff-created" : "Student-submitted"}</StatusBadge></TableCell>}
            <TableCell><VerificationBadge status={a.status} /></TableCell>
            <TableCell className="hidden lg:table-cell"><DocCount count={a.documentCount} /></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
