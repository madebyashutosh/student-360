"use client";

import { format } from "date-fns";
import { DatePicker } from "@/components/shared/date-picker";
import { FormMessage } from "@/components/shared/form-message";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export const toDateString = (d: Date | undefined) => (d ? format(d, "yyyy-MM-dd") : undefined);
export const toLocalDate = (value: string | Date | null | undefined) => (value ? new Date(`${new Date(value).toISOString().slice(0, 10)}T00:00:00`) : undefined);

export function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && !error && <p className="text-xs text-muted-foreground">{hint}</p>}
      <FormMessage>{error}</FormMessage>
    </div>
  );
}

export function TextField({ id, label, value, onChange, error, hint, rows = 3, maxLength = 4000 }: { id: string; label: string; value: string; onChange: (v: string) => void; error?: string; hint?: string; rows?: number; maxLength?: number }) {
  return (
    <Field id={id} label={label} error={error} hint={hint}>
      <Textarea id={id} rows={rows} maxLength={maxLength} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={!!error} />
    </Field>
  );
}

export function DateField({ id, label, value, onChange, error, hint }: { id: string; label: string; value: Date | undefined; onChange: (d: Date | undefined) => void; error?: string; hint?: string }) {
  return (
    <Field id={id} label={label} error={error} hint={hint}>
      <DatePicker id={id} value={value} onChange={onChange} invalid={!!error} className="w-full" />
    </Field>
  );
}
