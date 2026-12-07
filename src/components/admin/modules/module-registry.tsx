"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ModuleIcon } from "@/components/shared/module-icon";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { apiRequest } from "@/lib/api/client";
import { ACTION_LABELS, CATEGORY_LABELS, ROLE_META } from "@/modules/access/shared";
import type { ModuleView } from "@/modules/access";

export function ModuleRegistry({ modules, canManage }: { modules: ModuleView[]; canManage: boolean }) {
  const router = useRouter();
  const [disabling, setDisabling] = useState<ModuleView | null>(null);
  const [pending, setPending] = useState(false);

  async function update(m: ModuleView, patch: { enabled?: boolean; showInNav?: boolean }) {
    setPending(true);
    try {
      await apiRequest(`/api/v1/admin/modules/${m.key}`, "PATCH", patch);
      toast.success(
        patch.enabled !== undefined
          ? `${m.name} ${patch.enabled ? "enabled" : "disabled"}`
          : `Navigation entry ${patch.showInNav ? "shown" : "hidden"}`,
      );
      setDisabling(null);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        A disabled module is blocked everywhere: navigation, direct URLs and API calls, for every role including
        administrators.
      </p>
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Module</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Route</TableHead>
              <TableHead>Actions</TableHead>
              <TableHead>Roles with access</TableHead>
              <TableHead>Enabled</TableHead>
              <TableHead>In navigation</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {modules.map((m) => (
              <TableRow key={m.key}>
                <TableCell className="min-w-64">
                  <div className="flex items-start gap-2">
                    <ModuleIcon name={m.icon} className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0">
                      <p className="font-medium">
                        {m.name}{" "}
                        {!m.implemented && (
                          <Badge variant="outline" className="ml-1 align-middle font-normal">
                            Not built yet
                          </Badge>
                        )}
                      </p>
                      <p className="text-xs whitespace-normal text-muted-foreground">{m.description}</p>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="whitespace-nowrap">{CATEGORY_LABELS[m.category]}</TableCell>
                <TableCell className="font-mono text-xs">{m.route}</TableCell>
                <TableCell className="max-w-48 text-xs whitespace-normal text-muted-foreground">
                  {m.actions.map((a) => ACTION_LABELS[a]).join(", ")}
                </TableCell>
                <TableCell className="max-w-56 text-xs whitespace-normal text-muted-foreground">
                  {["ADMINISTRATOR", ...m.assignedRoles.filter((r) => r !== "ADMINISTRATOR")]
                    .map((r) => ROLE_META[r as keyof typeof ROLE_META].label)
                    .join(", ")}
                </TableCell>
                <TableCell>
                  {m.isCore ? (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span>
                          <Switch checked disabled aria-label={`${m.name} is a core module`} />
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>Core module: always enabled</TooltipContent>
                    </Tooltip>
                  ) : (
                    <Switch
                      checked={m.enabled}
                      disabled={!canManage || pending}
                      aria-label={`Enable ${m.name}`}
                      onCheckedChange={(v) => (v ? update(m, { enabled: true }) : setDisabling(m))}
                    />
                  )}
                </TableCell>
                <TableCell>
                  <Switch
                    checked={m.showInNav}
                    disabled={!canManage || pending}
                    aria-label={`Show ${m.name} in navigation`}
                    onCheckedChange={(v) => update(m, { showInNav: v })}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ConfirmDialog
        open={!!disabling}
        onOpenChange={(v) => !v && setDisabling(null)}
        title={`Disable ${disabling?.name ?? "module"}?`}
        description="Users will immediately lose access to this module, including direct links and API calls."
        confirmLabel="Disable module"
        destructive
        pending={pending}
        onConfirm={() => disabling && update(disabling, { enabled: false })}
      />
    </div>
  );
}
