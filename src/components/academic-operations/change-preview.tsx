import { StatusBadge } from "@/components/shared/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { timeRange, type ChangePreview } from "@/modules/academic-operations/shared";
import { TypeTag, formatDay } from "./ops-ui";

/** Dry-run result: which sessions would be placed or moved, and which cannot be placed. */
export function ChangePreviewPanel({ preview }: { preview: ChangePreview }) {
  const empty = preview.proposals.length === 0 && preview.unplaced.length === 0;
  return (
    <div className="space-y-2">
      {empty ? (
        <Alert variant="info"><AlertTitle>No other sessions are affected</AlertTitle></Alert>
      ) : (
        <p className="text-sm text-muted-foreground">
          {preview.proposals.length} session(s) affected · {preview.shifted} shifted later
        </p>
      )}
      {preview.unplaced.length > 0 && (
        <Alert variant="warning">
          <AlertTitle>{preview.unplaced.length} session(s) cannot be placed</AlertTitle>
          <AlertDescription><ul className="list-disc pl-4">{preview.unplaced.map((u) => <li key={u.plannedSessionId}>#{u.sequence}: {u.message}</li>)}</ul></AlertDescription>
        </Alert>
      )}
      {preview.proposals.length > 0 && (
        <div className="max-h-64 overflow-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow><TableHead>#</TableHead><TableHead>Type</TableHead><TableHead>Topic</TableHead><TableHead>From</TableHead><TableHead>To</TableHead><TableHead /></TableRow>
            </TableHeader>
            <TableBody>
              {preview.proposals.map((p) => (
                <TableRow key={p.plannedSessionId}>
                  <TableCell className="tabular-nums">{p.sequence}</TableCell>
                  <TableCell><TypeTag type={p.type} /></TableCell>
                  <TableCell className="max-w-48 truncate">{p.topic}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{p.from ? `${formatDay(p.from.date)} ${timeRange(p.from.startMinutes, p.from.endMinutes)}` : "—"}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{formatDay(p.to.date)} {timeRange(p.to.startMinutes, p.to.endMinutes)}</TableCell>
                  <TableCell>{p.kind === "NEW" ? <StatusBadge status="info">New</StatusBadge> : <StatusBadge status="pending">Moved</StatusBadge>}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
