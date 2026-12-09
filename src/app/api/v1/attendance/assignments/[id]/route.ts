import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { removeAssignment } from "@/modules/attendance";

export const DELETE = handle(async (_request: Request, ctx: RouteContext<"/api/v1/attendance/assignments/[id]">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  await removeAssignment(actor, id);
  return ok({ removed: true });
});
