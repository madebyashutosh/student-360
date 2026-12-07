import { Check, Minus, X } from "lucide-react";
import { ACTION_LABELS, ACTIONS, type ModuleAction } from "@/modules/access/shared";
import { cn } from "@/lib/utils";

export type CellState = "granted" | "missing" | "na" | "disabled";

export function cellState(module: { enabled: boolean; available: ModuleAction[] }, granted: ModuleAction[], action: ModuleAction): CellState {
  if (!module.available.includes(action)) return "na";
  if (!module.enabled) return "disabled";
  return granted.includes(action) ? "granted" : "missing";
}

const STATE_LABEL: Record<CellState, string> = {
  granted: "Granted",
  missing: "Not granted",
  na: "Not applicable to this module",
  disabled: "Module disabled",
};

/** One permission result as an icon with an accessible label. */
export function ActionCell({ state, action }: { state: CellState; action: ModuleAction }) {
  const label = `${ACTION_LABELS[action]}: ${STATE_LABEL[state]}`;
  return (
    <span role="img" aria-label={label} title={label} className="inline-flex size-5 items-center justify-center">
      {state === "granted" && <Check aria-hidden className="size-4 text-success" />}
      {state === "missing" && <X aria-hidden className="size-3.5 text-muted-foreground/60" />}
      {(state === "na" || state === "disabled") && <Minus aria-hidden className="size-3.5 text-muted-foreground/40" />}
    </span>
  );
}

const ABBREVIATION: Record<ModuleAction, string> = {
  VIEW: "V",
  CREATE: "C",
  EDIT: "E",
  DELETE: "D",
  EXPORT: "X",
  APPROVE: "A",
  MANAGE: "M",
};

/** Compact row of the seven actions, used where a full table column per action would be too wide. */
export function ActionChips({ state }: { state: (action: ModuleAction) => CellState }) {
  return (
    <span className="inline-flex gap-0.5">
      {ACTIONS.map((action) => {
        const s = state(action);
        const label = `${ACTION_LABELS[action]}: ${STATE_LABEL[s]}`;
        return (
          <span
            key={action}
            role="img"
            aria-label={label}
            title={label}
            className={cn(
              "inline-flex size-5 items-center justify-center rounded-md font-mono text-[10px] font-semibold",
              s === "granted" && "bg-success/15 text-success",
              s === "missing" && "bg-muted text-muted-foreground/60",
              (s === "na" || s === "disabled") && "text-muted-foreground/30",
            )}
          >
            {s === "na" || s === "disabled" ? "·" : ABBREVIATION[action]}
          </span>
        );
      })}
    </span>
  );
}

export function PermissionLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground" aria-label="Legend">
      <span className="inline-flex items-center gap-1.5"><Check aria-hidden className="size-3.5 text-success" /> Granted</span>
      <span className="inline-flex items-center gap-1.5"><X aria-hidden className="size-3.5" /> Not granted</span>
      <span className="inline-flex items-center gap-1.5"><Minus aria-hidden className="size-3.5" /> Not applicable or module disabled</span>
    </div>
  );
}

export function ChipLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
      {ACTIONS.map((a) => (
        <span key={a} className="inline-flex items-center gap-1">
          <span className="inline-flex size-5 items-center justify-center rounded-md bg-success/15 font-mono text-[10px] font-semibold text-success">
            {ABBREVIATION[a]}
          </span>
          {ACTION_LABELS[a]}
        </span>
      ))}
      <span className="inline-flex items-center gap-1">
        <span className="inline-flex size-5 items-center justify-center rounded-md bg-muted font-mono text-[10px] font-semibold text-muted-foreground/60">V</span>
        Not granted
      </span>
      <span className="inline-flex items-center gap-1">
        <span className="inline-flex size-5 items-center justify-center text-muted-foreground/30">·</span>
        Not applicable / disabled
      </span>
    </div>
  );
}
