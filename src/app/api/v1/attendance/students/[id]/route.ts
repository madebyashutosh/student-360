import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getStudentAttendance } from "@/modules/attendance";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/attendance/students/[id]">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  return ok(await getStudentAttendance(actor, id));
});
