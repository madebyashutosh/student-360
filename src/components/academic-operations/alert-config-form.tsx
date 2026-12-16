"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { FormMessage } from "@/components/shared/form-message";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import type { AlertConfigValues } from "@/modules/academic-operations/calc";
import { apiMessage } from "./ops-ui";

type Config = AlertConfigValues & { source?: "DEPARTMENT" | "INSTITUTION" | "DEFAULT" };
const INSTITUTION = "__institution__";
const SOURCE_LABEL = { DEPARTMENT: "Department setting", INSTITUTION: "Institution setting", DEFAULT: "Built-in defaults" } as const;

const FIELDS: { key: keyof AlertConfigValues; label: string; hint: string; step?: string }[] = [
  { key: "attentionBehindPercent", label: "Attention when behind by (points)", hint: "Completion trails the schedule by this many percentage points." },
  { key: "criticalBehindPercent", label: "Critical when behind by (points)", hint: "Must be at least the attention value." },
  { key: "criticalCancellations", label: "Critical after cancellations", hint: "Cancelled or not-conducted lectures of one subject.", step: "1" },
  { key: "attendanceMarginPercent", label: "Attendance warning margin (points)", hint: "Students within this margin above the threshold count as approaching it." },
];

export function AlertConfigForm({ departments, initial, canEdit }: { departments: { id: string; name: string }[]; initial: Config; canEdit: boolean }) {
  const router = useRouter();
  const [scope, setScope] = useState(INSTITUTION);
  const [values, setValues] = useState<Record<keyof AlertConfigValues, string>>(toText(initial));
  const [source, setSource] = useState<Config["source"]>(initial.source);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function changeScope(next: string) {
    setScope(next);
    setErrors({});
    try {
      const config = await apiRequest<Config>(`/api/v1/academic-operations/alert-config${next === INSTITUTION ? "" : `?departmentId=${next}`}`, "GET");
      setValues(toText(config));
      setSource(config.source);
    } catch (err) {
      toast.error(apiMessage(err, "Could not load the thresholds"));
    }
  }

  async function save() {
    setBusy(true);
    setErrors({});
    try {
      await apiRequest("/api/v1/academic-operations/alert-config", "PUT", { departmentId: scope === INSTITUTION ? null : scope, ...values });
      toast.success("Alert thresholds saved. Schedule pace statuses use them now.");
      router.refresh();
    } catch (err) {
      if (err instanceof ApiClientError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      toast.error(apiMessage(err, "The thresholds could not be saved"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4 p-4">
      <p className="text-sm text-muted-foreground">
        Schedule pace statuses compare completed lectures with where the schedule says they should be. Showing: {source ? SOURCE_LABEL[source] : "current values"}.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="space-y-1.5">
          <Label htmlFor="ac-scope">Applies to</Label>
          <Select value={scope} onValueChange={changeScope} disabled={!canEdit && departments.length === 0}>
            <SelectTrigger id="ac-scope" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={INSTITUTION}>Institution default</SelectItem>
              {departments.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        {FIELDS.map((f) => (
          <div key={f.key} className="space-y-1.5">
            <Label htmlFor={`ac-${f.key}`}>{f.label}</Label>
            <Input
              id={`ac-${f.key}`}
              type="number"
              inputMode="decimal"
              min={0}
              step={f.step ?? "0.5"}
              value={values[f.key]}
              disabled={!canEdit}
              aria-invalid={!!errors[f.key]}
              onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
            />
            <FormMessage>{errors[f.key]}</FormMessage>
            <p className="text-xs text-muted-foreground">{f.hint}</p>
          </div>
        ))}
      </div>
      {canEdit && (
        <Button onClick={save} disabled={busy}>
          {busy && <Loader2 className="animate-spin" />} Save thresholds
        </Button>
      )}
    </div>
  );
}

function toText(c: AlertConfigValues): Record<keyof AlertConfigValues, string> {
  return {
    attentionBehindPercent: String(c.attentionBehindPercent),
    criticalBehindPercent: String(c.criticalBehindPercent),
    criticalCancellations: String(c.criticalCancellations),
    attendanceMarginPercent: String(c.attendanceMarginPercent),
  };
}
