import { FileText } from "lucide-react";
import { formatDate } from "@/lib/utils";

export interface ListedDocument {
  id: string;
  fileName: string;
  size: number;
  uploadedAt: Date;
  uploadedBy?: { name: string } | null;
  removedAt?: Date | null;
  href: string;
}

/** Read-only document list. Links go through the authenticated document route, never to storage. */
export function DocumentList({ documents, action, empty = "No documents attached.", note }: { documents: ListedDocument[]; action?: (d: ListedDocument) => React.ReactNode; empty?: string; note?: (d: ListedDocument) => React.ReactNode }) {
  if (documents.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="divide-y rounded-md border">
      {documents.map((d) => (
        <li key={d.id} className="flex items-center justify-between gap-2 px-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <div className="min-w-0">
              <a href={d.href} target="_blank" rel="noopener noreferrer" className={`block truncate text-sm font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring ${d.removedAt ? "text-muted-foreground line-through" : ""}`}>{d.fileName}</a>
              <p className="truncate text-xs text-muted-foreground">
                {Math.max(1, Math.round(d.size / 1024))} KB · {formatDate(d.uploadedAt)}{d.uploadedBy ? ` · ${d.uploadedBy.name}` : ""}
                {d.removedAt ? ` · removed ${formatDate(d.removedAt)}` : ""}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">{note?.(d)}{action?.(d)}</div>
        </li>
      ))}
    </ul>
  );
}
