import type { Actor } from "@/lib/permissions/types";
import type { PersonaKey, StudentDef } from "./catalog";
import { email } from "./config";
import { actorFor } from "./runtime";

/** A student selector: a persona key, or `COHORT#seq` (e.g. `BTCSE-2024-A#5`). */
export type Sel = PersonaKey | `${string}#${number}`;

export interface Resolved {
  def: StudentDef;
  actor: Actor;
}

export async function resolveStudent(all: StudentDef[], sel: Sel): Promise<Resolved | undefined> {
  const def = sel.includes("#") ? all.find((s) => `${s.cohort.key}#${s.seq}` === sel) : all.find((s) => s.persona === sel);
  if (!def) return undefined;
  try {
    return { def, actor: await actorFor(email(def.emailLocal)) };
  } catch {
    return undefined;
  }
}

export async function resolveMany(all: StudentDef[], sels: Sel[]): Promise<Resolved[]> {
  const out: Resolved[] = [];
  for (const s of sels) {
    const r = await resolveStudent(all, s);
    if (r) out.push(r);
  }
  return out;
}
