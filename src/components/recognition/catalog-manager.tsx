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
import type { CategoryView } from "@/modules/recognition/shared";
import { Panel, errorMessage } from "./recognition-ui";

async function call(run: () => Promise<unknown>, done: string, fail: string, router: ReturnType<typeof useRouter>, setBusy: (b: boolean) => void) {
  setBusy(true);
  try {
    await run();
    toast.success(done);
    router.refresh();
    return true;
  } catch (err) {
    toast.error(errorMessage(err, fail));
    return false;
  } finally {
    setBusy(false);
  }
}

function ActiveSwitch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <Switch checked={checked} onCheckedChange={onChange} aria-label={label} disabled={disabled} />;
}

function BadgeAdder({ categoryId }: { categoryId: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form className="flex gap-2 px-4 py-3" onSubmit={async (e) => { e.preventDefault(); if (name.trim() && (await call(() => apiRequest(`/api/v1/recognition/categories/${categoryId}/badges`, "POST", { name }), "Badge added.", "The badge could not be added", router, setBusy))) setName(""); }}>
      <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} placeholder="New badge name" aria-label="New badge name" className="max-w-xs" />
      <Button type="submit" variant="outline" disabled={busy || !name.trim()}>{busy ? <Loader2 className="animate-spin" /> : <Plus />} Add badge</Button>
    </form>
  );
}

/** Administrator tool: categories and badges are institutional configuration. Entries are deactivated, never deleted, so history stays intact. */
export function CatalogManager({ categories }: { categories: CategoryView[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");

  return (
    <div className="space-y-4">
      <Panel title="New category">
        <form className="grid gap-3 p-4 sm:grid-cols-[1fr_2fr_auto] sm:items-end" onSubmit={async (e) => { e.preventDefault(); if (await call(() => apiRequest("/api/v1/recognition/categories", "POST", { code, name }), "Category added.", "The category could not be added", router, setBusy)) { setCode(""); setName(""); } }}>
          <Field id="cat-code" label="Code" hint="Letters, digits, underscores"><Input id="cat-code" value={code} maxLength={40} onChange={(e) => setCode(e.target.value)} /></Field>
          <Field id="cat-name" label="Name"><Input id="cat-name" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} /></Field>
          <Button type="submit" disabled={busy || !code.trim() || !name.trim()}>{busy ? <Loader2 className="animate-spin" /> : <Plus />} Add category</Button>
        </form>
      </Panel>
      {categories.map((c) => (
        <Panel key={c.id} title={c.name} actions={<div className="flex items-center gap-2"><span className="font-mono text-xs text-muted-foreground">{c.code}</span>{!c.isActive && <StatusBadge status="neutral">Inactive</StatusBadge>}<ActiveSwitch label={`${c.name} active`} checked={c.isActive} disabled={busy} onChange={(v) => void call(() => apiRequest(`/api/v1/recognition/categories/${c.id}`, "PATCH", { isActive: v }), v ? "Category activated." : "Category deactivated.", "The category could not be updated", router, setBusy)} /></div>}>
          <ul className="divide-y">
            {c.badges.length === 0 && <li className="px-4 py-2 text-sm text-muted-foreground">No badges yet.</li>}
            {c.badges.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-2 px-4 py-2 text-sm">
                <span className={b.isActive ? "" : "text-muted-foreground"}>{b.name}</span>
                <ActiveSwitch label={`${b.name} active`} checked={b.isActive} disabled={busy} onChange={(v) => void call(() => apiRequest(`/api/v1/recognition/badges/${b.id}`, "PATCH", { isActive: v }), v ? "Badge activated." : "Badge deactivated.", "The badge could not be updated", router, setBusy)} />
              </li>
            ))}
          </ul>
          <div className="border-t"><BadgeAdder categoryId={c.id} /></div>
        </Panel>
      ))}
      <p className="text-xs text-muted-foreground">Deactivated categories and badges disappear from new recognitions but stay on existing records.</p>
    </div>
  );
}
