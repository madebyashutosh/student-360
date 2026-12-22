import { BookOpen } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDay } from "@/components/attendance/attendance-ui";
import type { MySection } from "@/modules/attendance/shared";

function Row({ s }: { s: MySection }) {
  return (
    <li>
      <Link
        href={`/attendance/history?subject=${s.subjectId}&section=${s.sectionId}`}
        prefetch={false}
        className="flex flex-col gap-1 rounded-lg border bg-card p-4 hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="min-w-0">
          <p className="truncate text-base font-semibold">{s.subjectName} – Section {s.sectionName} – Batch {s.admissionYear}</p>
          <p className="text-sm text-muted-foreground"><span className="font-mono text-xs">{s.subjectCode}</span> · {s.programName}</p>
        </div>
        <p className="text-sm text-muted-foreground tabular-nums">
          {s.students === null ? "Students: not available" : `${s.students} students`} · {s.submitted} of {s.held} classes recorded{s.lastSubmitted && ` · last ${formatDay(s.lastSubmitted)}`}
        </p>
      </Link>
    </li>
  );
}

/** One row per subject taught to a section. The current year is open; earlier years stay one click away. */
export function MySectionsList({ sections }: { sections: MySection[] }) {
  if (!sections.length) {
    return <EmptyState icon={BookOpen} title="No sections assigned yet" description="Your department office assigns subjects and sections to you. Once they do, they appear here." />;
  }
  const years = [...new Set(sections.map((s) => s.academicYear))].sort().reverse();
  return (
    <div className="space-y-6">
      {years.map((year, i) => {
        const rows = sections.filter((s) => s.academicYear === year);
        const list = <ul className="space-y-3">{rows.map((s) => <Row key={`${s.subjectId}-${s.sectionId}`} s={s} />)}</ul>;
        return i === 0 ? (
          <section key={year} aria-label={`Academic year ${year}`} className="space-y-3">
            <h2 className="text-sm font-semibold text-muted-foreground">Academic year {year}</h2>
            {list}
          </section>
        ) : (
          <details key={year} className="group space-y-3">
            <summary className="cursor-pointer rounded-md text-sm font-semibold text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">Academic year {year} · {rows.length} sections</summary>
            <div className="pt-3">{list}</div>
          </details>
        );
      })}
    </div>
  );
}
