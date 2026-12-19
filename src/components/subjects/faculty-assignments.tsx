"use client";

import { Loader2, Plus, Trash2, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ContextPicker, emptyContext, type PickedContext } from "@/components/attendance/context-picker";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import type { AssignmentView, AttendanceOptions } from "@/modules/attendance/shared";

const message = (err: unknown, fallback: string) => (err instanceof ApiClientError ? err.message : fallback);

interface Props {
  options: AttendanceOptions;
  assignments: AssignmentView[];
  faculty: { id: string; name: string; departmentId: string | null }[];
  /** True when URL filters are narrowing the list, so an empty list is not "nothing assigned yet". */
  filtered: boolean;
  canAssign: boolean;
}

interface Group { key: string; academicYear: string; subjectCode: string; subjectName: string; section: string; people: AssignmentView[] }

/** One row per academic year, subject and section, listing every faculty member assigned to it. */
function group(assignments: AssignmentView[]): Group[] {
  const map = new Map<string, Group>();
  for (const a of assignments) {
    const key = `${a.academicYear}|${a.subjectId}|${a.sectionId}`;
    const g = map.get(key) ?? { key, academicYear: a.academicYear, subjectCode: a.subjectCode, subjectName: a.subjectName, section: `Section ${a.sectionName} · ${a.programName} ${a.admissionYear}`, people: [] };
    g.people.push(a);
    map.set(key, g);
  }
  return [...map.values()];
}

export function FacultyAssignments({ options, assignments, faculty, filtered, canAssign }: Props) {
  const router = useRouter();
  const [ctx, setCtx] = useState<PickedContext>(() => emptyContext(options));
  const [facultyId, setFacultyId] = useState("");
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<AssignmentView | null>(null);

  const program = options.structure.programs.find((p) => p.id === ctx.programId);
  // Only faculty of the program's department can be assigned; the server enforces the same rule.
  const eligible = useMemo(() => faculty.filter((f) => !program || f.departmentId === program.departmentId), [faculty, program]);
  const duplicate = !!facultyId && assignments.some((a) => a.facultyId === facultyId && a.subjectId === ctx.subjectId && a.sectionId === ctx.sectionId && a.academicYear === ctx.academicYear);
  const groups = useMemo(() => group(assignments), [assignments]);

  async function assign() {
    setBusy(true);
    try {
      await apiRequest("/api/v1/attendance/assignments", "POST", { facultyId, subjectId: ctx.subjectId, sectionId: ctx.sectionId, academicYear: ctx.academicYear });
      toast.success("Faculty assigned");
      setFacultyId("");
      router.refresh();
    } catch (err) {
      toast.error(message(err, "The assignment could not be saved"));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!removing) return;
    setBusy(true);
    try {
      await apiRequest(`/api/v1/attendance/assignments/${removing.id}`, "DELETE");
      toast.success("Assignment removed");
      setRemoving(null);
      router.refresh();
    } catch (err) {
      toast.error(message(err, "Could not remove this assignment"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {canAssign && (
        <section className="rounded-lg border bg-card" aria-labelledby="assign-title">
          <h2 id="assign-title" className="border-b px-4 py-2.5 text-sm font-semibold">Assign faculty</h2>
          <div className="space-y-4 p-4">
            <p className="text-sm text-muted-foreground">
              Choose where the subject is taught, then the faculty member. Several faculty can teach the same subject and section. Assigned faculty can mark attendance and be chosen for lecture plans of that section.
            </p>
            <ContextPicker options={options} value={ctx} onChange={(next) => { setCtx(next); if (next.programId !== ctx.programId) setFacultyId(""); }} />
            <div className="space-y-1.5 sm:max-w-xs">
              <Label htmlFor="as-faculty">Faculty member</Label>
              <Select value={facultyId} onValueChange={setFacultyId} disabled={eligible.length === 0}>
                <SelectTrigger id="as-faculty" className="w-full"><SelectValue placeholder={eligible.length === 0 ? "No active faculty in this department" : "Select faculty"} /></SelectTrigger>
                <SelectContent>{eligible.map((f) => <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            {duplicate && <p role="alert" className="text-sm text-destructive">This faculty member is already assigned to that subject and section for {ctx.academicYear}.</p>}
            <Button onClick={assign} disabled={busy || duplicate || !facultyId || !ctx.subjectId || !ctx.sectionId || !ctx.academicYear}>
              {busy ? <Loader2 className="animate-spin" /> : <Plus />} Assign
            </Button>
          </div>
        </section>
      )}

      <section className="rounded-lg border bg-card" aria-labelledby="assigned-title">
        <h2 id="assigned-title" className="border-b px-4 py-2.5 text-sm font-semibold">Current assignments</h2>
        {groups.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={Users}
              title={filtered ? "No assignments match the filters" : "No faculty assigned yet"}
              description={filtered ? "Try clearing a filter." : "Assign a faculty member above so they can mark attendance and be chosen for lecture plans."}
            />
          </div>
        ) : (
          <Table>
            <TableHeader><TableRow><TableHead>Subject</TableHead><TableHead>Section</TableHead><TableHead>Year</TableHead><TableHead>Faculty</TableHead></TableRow></TableHeader>
            <TableBody>
              {groups.map((g) => (
                <TableRow key={g.key}>
                  <TableCell className="max-w-56 truncate"><span className="font-mono text-xs">{g.subjectCode}</span> {g.subjectName}</TableCell>
                  <TableCell>{g.section}</TableCell>
                  <TableCell>{g.academicYear}</TableCell>
                  <TableCell>
                    <ul className="flex flex-wrap gap-x-4 gap-y-1">
                      {g.people.map((a) => (
                        <li key={a.id} className="flex items-center gap-1">
                          {a.facultyName}
                          {canAssign && (
                            <Button variant="ghost" size="icon-sm" className="size-6" aria-label={`Remove ${a.facultyName} from ${a.subjectCode}, section ${a.sectionName}`} onClick={() => setRemoving(a)}>
                              <Trash2 />
                            </Button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {assignments.length >= 500 && <p className="border-t px-4 py-2 text-xs text-muted-foreground">Showing the 500 most recent assignments. Use the filters to narrow the list.</p>}
      </section>

      <ConfirmDialog
        open={!!removing}
        onOpenChange={(v) => !v && setRemoving(null)}
        pending={busy}
        destructive
        title="Remove this assignment?"
        description={removing ? `${removing.facultyName} · ${removing.subjectCode} · Section ${removing.sectionName} · ${removing.academicYear}. Existing lecture plans, lectures and attendance are kept, but the faculty member can no longer mark new attendance for it, and a plan that names them is flagged until reassigned.` : ""}
        confirmLabel="Remove"
        onConfirm={remove}
      />
    </div>
  );
}
