"use client";

import { Loader2, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Field } from "@/components/mentoring/form-parts";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { apiRequest } from "@/lib/api/client";
import type { CategoryView } from "@/modules/conduct/shared";
import { Panel, errorMessage } from "./conduct-ui";

/** Administrator tool: incident categories are institutional configuration. Entries are deactivated, never deleted. */
export function ConductCategoryManager({ categories }: { categories: CategoryView[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");

  async function run(fn: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await fn();
      toast.success(done);
      router.refresh();
      return true;
    } catch (err) {
      toast.error(errorMessage(err, "The change could not be saved"));
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Panel title="New incident category">
        <form className="grid gap-3 p-4 sm:grid-cols-[1fr_2fr_auto] sm:items-end" onSubmit={async (e) => { e.preventDefault(); if (await run(() => apiRequest("/api/v1/conduct/categories", "POST", { code, name }), "Category added.")) { setCode(""); setName(""); } }}>
          <Field id="cc-code" label="Code" hint="Letters, digits, underscores"><Input id="cc-code" value={code} maxLength={40} onChange={(e) => setCode(e.target.value)} /></Field>
          <Field id="cc-name" label="Name"><Input id="cc-name" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} /></Field>
          <Button type="submit" disabled={busy || !code.trim() || !name.trim()}>{busy ? <Loader2 className="animate-spin" /> : <Plus />} Add category</Button>
        </form>
      </Panel>
      <Panel title="Incident categories">
        <ul className="divide-y">
          {categories.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-2 px-4 py-2 text-sm">
              <span className="flex min-w-0 items-center gap-2"><span className={c.isActive ? "truncate" : "truncate text-muted-foreground"}>{c.name}</span><span className="font-mono text-xs text-muted-foreground">{c.code}</span>{!c.isActive && <StatusBadge status="neutral">Inactive</StatusBadge>}</span>
              <Switch checked={c.isActive} disabled={busy} aria-label={`${c.name} active`} onCheckedChange={(v) => void run(() => apiRequest(`/api/v1/conduct/categories/${c.id}`, "PATCH", { isActive: v }), v ? "Category activated." : "Category deactivated.")} />
            </li>
          ))}
        </ul>
      </Panel>
      <p className="text-xs text-muted-foreground">A category describes what was reported. It never implies that the report is true. Deactivated categories stay on existing cases.</p>
    </div>
  );
}
