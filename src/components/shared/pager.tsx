import Link from "next/link";
import { Button } from "@/components/ui/button";

/** Link-based pagination for server-rendered lists; keeps every other query parameter. */
export function Pager({ page, pageCount, total, pathname, params, pageParam = "page" }: { page: number; pageCount: number; total: number; pathname: string; params: Record<string, string | undefined>; pageParam?: string }) {
  const href = (p: number) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v && k !== pageParam) q.set(k, v);
    q.set(pageParam, String(p));
    return `${pathname}?${q}`;
  };
  return (
    <div className="flex items-center justify-between border-t px-3 py-2 text-xs text-muted-foreground">
      <span>{total.toLocaleString()} total</span>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="outline" asChild={page > 1} disabled={page <= 1}>{page > 1 ? <Link href={href(page - 1)}>Previous</Link> : <span>Previous</span>}</Button>
        <span className="tabular-nums">Page {page} of {Math.max(pageCount, 1)}</span>
        <Button size="sm" variant="outline" asChild={page < pageCount} disabled={page >= pageCount}>{page < pageCount ? <Link href={href(page + 1)}>Next</Link> : <span>Next</span>}</Button>
      </div>
    </div>
  );
}
