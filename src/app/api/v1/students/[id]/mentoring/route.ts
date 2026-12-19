import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getStudentMentoring } from "@/modules/mentoring";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/students/[id]/mentoring">) => {
  const actor = await requireActor();
  return ok(await getStudentMentoring(actor, (await ctx.params).id));
});
