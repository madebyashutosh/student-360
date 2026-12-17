import type { Actor } from "@/lib/permissions/types";
import { canAccessModule } from "@/modules/access";
import { isFacultyOnly } from "@/modules/academic-operations";

export interface OpsCaps {
  staff: boolean;
  faculty: boolean;
  /** Faculty whose only schedule access is their own classes. They land on the Timetable as "My classes". */
  facultyOnly: boolean;
  /** Plans, calendars, timetable generation and schedule changes. UX gate only; the API enforces it. */
  manage: boolean;
  /** Mark own lectures complete and report issues. */
  complete: boolean;
}

export async function getCaps(actor: Actor): Promise<OpsCaps> {
  const [create, edit] = await Promise.all([
    canAccessModule(actor, "academic-operations", "CREATE"),
    canAccessModule(actor, "academic-operations", "EDIT"),
  ]);
  return {
    staff: actor.roles.some((r) => r !== "STUDENT"),
    faculty: actor.roles.includes("FACULTY"),
    facultyOnly: isFacultyOnly(actor),
    manage: create && edit,
    complete: edit,
  };
}
