import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getStudentAcademicRecord } from "@/modules/academics";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/academics/students/[id]">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  return ok(await getStudentAcademicRecord(actor, id));
});
