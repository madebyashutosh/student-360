"use client";

import { HelpHint } from "@/components/shared/help-hint";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import type { ExaminationReview } from "@/modules/academics";
import type { ExaminationView, GradingSchemeView } from "@/modules/academics/shared";
import type { StructureTree } from "@/modules/institution/shared";
import { PlacementSelects } from "@/components/shared/placement-selects";

interface Props {
  examinations: ExaminationView[];
  structure: StructureTree;
  schemes: GradingSchemeView[];
  can: { create: boolean; publish: boolean; withdraw: boolean };
}

const errorMessage = (err: unknown, fallback: string) => (err instanceof ApiClientError ? err.message : fallback);

function CreateExaminationDialog({ open, onClose, structure, schemes }: { open: boolean; onClose: () => void; structure: Props["structure"]; schemes: Props["schemes"] }) {
  const router = useRouter();
  const [form, setForm] = useState({ name: "", academicYear: "", semester: "", departmentId: "", batch: "", gradingSchemeId: "", defaultMaxMarks: "100" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function save() {
    setBusy(true);
    setErrors({});
    try {
      await apiRequest("/api/v1/academics/examinations", "POST", {
        ...form,
        semester: Number(form.semester),
        gradingSchemeId: form.gradingSchemeId || undefined,
      });
      toast.success("Examination created");
      onClose();
      router.refresh();
    } catch (err) {
      if (err instanceof ApiClientError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      else setErrors({ form: errorMessage(err, "Could not create the examination") });
    } finally {
      setBusy(false);
    }
  }

  const field = (key: keyof typeof form, label: string, placeholder?: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={`exam-${key}`}>{label}</Label>
      <Input id={`exam-${key}`} value={form[key]} placeholder={placeholder} onChange={(e) => set(key)(e.target.value)} aria-invalid={!!errors[key]} />
      {errors[key] && <p className="text-xs text-destructive">{errors[key]}</p>}
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New examination</DialogTitle>
          <DialogDescription>An examination groups the marks of one batch for one semester. Marks are uploaded against it.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          {field("name", "Name", "End semester exam")}
          {field("academicYear", "Academic year", "2025-26")}
          <PlacementSelects
            idPrefix="exam"
            tree={structure}
            value={{ departmentId: form.departmentId, batch: form.batch, division: "", semester: form.semester }}
            onChange={(p) => setForm((f) => ({ ...f, departmentId: p.departmentId, batch: p.batch, semester: p.semester }))}
            errors={errors}
          />
          {field("defaultMaxMarks", "Default maximum marks")}
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Grading scheme</Label>
            <Select value={form.gradingSchemeId || "__default__"} onValueChange={(v) => set("gradingSchemeId")(v === "__default__" ? "" : v)}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__default__">Institution default</SelectItem>
                {schemes.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
        {errors.form && <p role="alert" className="text-sm text-destructive">{errors.form}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={save} disabled={busy}>{busy ? "Creating…" : "Create"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type Mode = "publish" | "withdraw";

function ReviewDialog({ exam, mode, onClose }: { exam: ExaminationView | null; mode: Mode; onClose: () => void }) {
  const router = useRouter();
  const [review, setReview] = useState<ExaminationReview | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (exam && mode === "publish" && loadedFor !== exam.id) {
    setLoadedFor(exam.id);
    setReview(null);
    setError(null);
    apiRequest<ExaminationReview>(`/api/v1/academics/examinations/${exam.id}/review`, "GET").then(setReview, (err) => setError(errorMessage(err, "Could not load the review")));
  }

  async function run() {
    if (!exam) return;
    setBusy(true);
    setError(null);
    try {
      if (mode === "publish") {
        const r = await apiRequest<{ published: number }>(`/api/v1/academics/examinations/${exam.id}/publish`, "POST", {});
        toast.success(`Published ${r.published} result(s)`);
      } else {
        const r = await apiRequest<{ withdrawn: number }>(`/api/v1/academics/examinations/${exam.id}/withdraw`, "POST", { reason });
        toast.success(`Withdrew ${r.withdrawn} result(s) back to draft`);
      }
      setLoadedFor(null);
      setReason("");
      onClose();
      router.refresh();
    } catch (err) {
      setError(errorMessage(err, "The action failed"));
    } finally {
      setBusy(false);
    }
  }

  function close() {
    setLoadedFor(null);
    setReason("");
    onClose();
  }

  return (
    <Dialog open={!!exam} onOpenChange={(o) => !o && close()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{mode === "publish" ? "Review and publish results" : "Withdraw published results"}</DialogTitle>
          <DialogDescription>
            {exam?.name} · {exam?.departmentName} · {exam?.batch} · Semester {exam?.semester}.{" "}
            {mode === "publish" ? "Publishing makes the results visible to students. It is audited." : "Results go back to draft and disappear from student views. A reason is recorded in the audit log."}{" "}
            <HelpHint to={mode === "publish" ? "academicsPublish" : "academicsWithdraw"} />
          </DialogDescription>
        </DialogHeader>
        {mode === "publish" ? (
          review ? (
            review.drafts === 0 ? (
              <p className="text-sm text-muted-foreground">There are no draft results to publish.</p>
            ) : (
              <div className="space-y-2">
                <p className="text-sm">{review.drafts} draft result(s) for {review.students} student(s).</p>
                <div className="max-h-64 overflow-auto rounded-lg border">
                  <Table>
                    <TableHeader><TableRow><TableHead>Subject</TableHead><TableHead className="text-right">Results</TableHead><TableHead className="text-right">Pass</TableHead><TableHead className="text-right">Fail</TableHead><TableHead className="text-right">Avg %</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {review.subjects.map((s) => (
                        <TableRow key={s.code}><TableCell><span className="font-mono text-xs">{s.code}</span> {s.name}</TableCell><TableCell className="text-right">{s.results}</TableCell><TableCell className="text-right">{s.passed}</TableCell><TableCell className="text-right">{s.failed}</TableCell><TableCell className="text-right">{s.averagePercent}</TableCell></TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )
          ) : (
            !error && <p className="text-sm text-muted-foreground">Loading review…</p>
          )
        ) : (
          <div className="space-y-1.5">
            <Label htmlFor="withdraw-reason">Reason</Label>
            <Textarea id="withdraw-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Marks entered against the wrong subject" />
          </div>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={busy}>Cancel</Button>
          <Button onClick={run} disabled={busy || (mode === "publish" ? !review || review.drafts === 0 : reason.trim().length < 5)} variant={mode === "withdraw" ? "destructive" : "default"}>
            {busy ? "Working…" : mode === "publish" ? "Publish results" : "Withdraw results"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ExaminationManager({ examinations, structure, schemes, can }: Props) {
  const [creating, setCreating] = useState(false);
  const [target, setTarget] = useState<{ exam: ExaminationView; mode: Mode } | null>(null);
  return (
    <div className="space-y-4">
      {can.create && (
        <div className="flex justify-end"><Button onClick={() => setCreating(true)}><Plus /> New examination</Button></div>
      )}
      {examinations.length === 0 ? (
        <EmptyState icon={Plus} title="No examinations" description="Create an examination, then upload marks against it." action={<HelpHint to="academicsExaminations" />} />
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow><TableHead>Examination</TableHead><TableHead>Department</TableHead><TableHead>Batch</TableHead><TableHead>Sem</TableHead><TableHead>Year</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {examinations.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="max-w-56 truncate font-medium">{e.name}</TableCell>
                  <TableCell>{e.departmentName}</TableCell>
                  <TableCell>{e.batch}</TableCell>
                  <TableCell>{e.semester}</TableCell>
                  <TableCell>{e.academicYear}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {e.drafts > 0 && <StatusBadge status="pending">{e.drafts} draft</StatusBadge>}
                      {e.published > 0 && <StatusBadge status="success">{e.published} published</StatusBadge>}
                      {e.drafts === 0 && e.published === 0 && <StatusBadge status="neutral">No marks</StatusBadge>}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      {can.publish && <Button size="sm" variant="outline" disabled={e.drafts === 0} onClick={() => setTarget({ exam: e, mode: "publish" })}>Review &amp; publish</Button>}
                      {can.withdraw && <Button size="sm" variant="ghost" disabled={e.published === 0} onClick={() => setTarget({ exam: e, mode: "withdraw" })}>Withdraw</Button>}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <CreateExaminationDialog open={creating} onClose={() => setCreating(false)} structure={structure} schemes={schemes} />
      <ReviewDialog exam={target?.exam ?? null} mode={target?.mode ?? "publish"} onClose={() => setTarget(null)} />
    </div>
  );
}
