import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { PageWindow } from "@/modules/audit/shared";

/** Server-driven pagination: boundary buttons render as truly disabled controls, not dead links. */
export function AuditPagination({
  total,
  paging,
  previousHref,
  nextHref,
}: {
  total: number;
  paging: PageWindow;
  previousHref: string;
  nextHref: string;
}) {
  return (
    <nav aria-label="Audit log pagination" className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <p className="text-muted-foreground" aria-live="polite">
        {total === 0
          ? "No entries"
          : `Showing ${paging.first}–${paging.last} of ${total} entr${total === 1 ? "y" : "ies"}`}
        {" · "}page {paging.page} of {paging.pageCount}
      </p>
      <div className="flex gap-2">
        {paging.hasPrevious ? (
          <Button asChild variant="outline" size="sm">
            <Link href={previousHref} rel="prev">
              <ChevronLeft aria-hidden /> Previous
            </Link>
          </Button>
        ) : (
          <Button variant="outline" size="sm" disabled>
            <ChevronLeft aria-hidden /> Previous
          </Button>
        )}
        {paging.hasNext ? (
          <Button asChild variant="outline" size="sm">
            <Link href={nextHref} rel="next">
              Next <ChevronRight aria-hidden />
            </Link>
          </Button>
        ) : (
          <Button variant="outline" size="sm" disabled>
            Next <ChevronRight aria-hidden />
          </Button>
        )}
      </div>
    </nav>
  );
}
