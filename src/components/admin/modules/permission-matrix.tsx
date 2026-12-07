"use client";

import { Lock, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { Fragment, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ModuleIcon } from "@/components/shared/module-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiRequest } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import {
  ACTION_LABELS,
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  LEVEL_LABELS,
  ROLE_META,
  levelOf,
  normalizeActions,
  type ModuleAction,
  type PermissionLevel,
  type Role,
} from "@/modules/access/shared";
import type { PermissionMatrix } from "@/modules/access";

const LEVEL_STYLE: Record<PermissionLevel, string> = {
  none: "text-muted-foreground",
  view: "text-informational",
  edit: "text-warning",
  full: "text-success",
};

export function PermissionMatrixView({ matrix, canManage }: { matrix: PermissionMatrix; canManage: boolean }) {
  const router = useRouter();
  const [grants, setGrants] = useState(matrix.grants);
  const [resetRole, setResetRole] = useState<Role | null>(null);
  const [resetting, setResetting] = useState(false);

  async function save(role: Role, moduleKey: string, available: ModuleAction[], requested: ModuleAction[]) {
    const next = normalizeActions(requested, available);
    const previous = grants;
    setGrants({ ...grants, [role]: { ...grants[role], [moduleKey]: next } });
    try {
      await apiRequest("/api/v1/admin/permissions", "PUT", { role, moduleKey, actions: next });
      router.refresh();
    } catch (err) {
      setGrants(previous);
      toast.error(err instanceof Error ? err.message : "Could not save permissions");
    }
  }

  async function confirmReset() {
    if (!resetRole) return;
    setResetting(true);
    try {
      await apiRequest("/api/v1/admin/permissions/reset", "POST", { role: resetRole });
      toast.success(`${ROLE_META[resetRole].label} restored to its preset`);
      setResetRole(null);
      router.refresh();
      const fresh = await apiRequest<PermissionMatrix>("/api/v1/admin/permissions", "GET");
      setGrants(fresh.grants);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not restore preset");
    } finally {
      setResetting(false);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Choose what each role can do in every module. Changes apply immediately on the server. Module access does not
        grant access to student records outside a user&apos;s scope (own record, assigned students, department).
      </p>
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="min-w-56">Module</TableHead>
              {matrix.roles.map((role) => (
                <TableHead key={role} className="min-w-36">
                  <div className="flex items-center justify-between gap-1">
                    <span>{ROLE_META[role].label}</span>
                    {role === "ADMINISTRATOR" ? (
                      <Lock aria-label="Fixed" className="size-3.5 text-muted-foreground" />
                    ) : (
                      canManage && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-6"
                          aria-label={`Restore ${ROLE_META[role].label} preset`}
                          onClick={() => setResetRole(role)}
                        >
                          <RotateCcw />
                        </Button>
                      )
                    )}
                  </div>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {CATEGORY_ORDER.map((category) => {
              const mods = matrix.modules.filter((m) => m.category === category);
              if (mods.length === 0) return null;
              return (
                <Fragment key={category}>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableCell colSpan={matrix.roles.length + 1} className="py-1.5 text-xs font-semibold text-muted-foreground uppercase">
                      {CATEGORY_LABELS[category]}
                    </TableCell>
                  </TableRow>
                  {mods.map((m) => (
                    <TableRow key={m.key}>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <ModuleIcon name={m.icon} className="size-4 shrink-0 text-muted-foreground" />
                          <span className="font-medium">{m.name}</span>
                          {!m.enabled && <Badge variant="outline">Disabled</Badge>}
                        </div>
                      </TableCell>
                      {matrix.roles.map((role) => {
                        const actions = grants[role][m.key] ?? [];
                        const level = levelOf(actions);
                        const locked = role === "ADMINISTRATOR" || !canManage;
                        return (
                          <TableCell key={role}>
                            <Popover>
                              <PopoverTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className={cn("h-7 px-2 font-medium", LEVEL_STYLE[level])}
                                  aria-label={`${ROLE_META[role].label} access to ${m.name}: ${LEVEL_LABELS[level]}`}
                                >
                                  {LEVEL_LABELS[level]}
                                </Button>
                              </PopoverTrigger>
                              <PopoverContent align="start" className="w-56 space-y-2">
                                <p className="text-xs font-semibold">
                                  {ROLE_META[role].label} · {m.name}
                                </p>
                                {m.actions.map((a) => (
                                  <div key={a} className="flex items-center gap-2">
                                    <Checkbox
                                      id={`${role}-${m.key}-${a}`}
                                      checked={actions.includes(a)}
                                      disabled={locked}
                                      onCheckedChange={(v) => {
                                        const set = new Set(actions);
                                        if (v === true) set.add(a);
                                        else {
                                          set.delete(a);
                                          if (a === "VIEW") set.clear();
                                        }
                                        void save(role, m.key, m.actions, [...set]);
                                      }}
                                    />
                                    <Label htmlFor={`${role}-${m.key}-${a}`} className="font-normal">
                                      {ACTION_LABELS[a]}
                                    </Label>
                                  </div>
                                ))}
                                {role === "ADMINISTRATOR" && (
                                  <p className="text-xs text-muted-foreground">Administrator access is fixed.</p>
                                )}
                              </PopoverContent>
                            </Popover>
                          </TableCell>
                        );
                      })}
                    </TableRow>
                  ))}
                </Fragment>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <ConfirmDialog
        open={!!resetRole}
        onOpenChange={(v) => !v && setResetRole(null)}
        title="Restore default preset?"
        description={
          resetRole
            ? `All module permissions for ${ROLE_META[resetRole].label} will be replaced with the built-in preset.`
            : ""
        }
        confirmLabel="Restore preset"
        pending={resetting}
        onConfirm={confirmReset}
      />
    </div>
  );
}
