import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getStudentRecognition } from "@/modules/recognition";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/students/[id]/recognition">) => {
  const actor = await requireActor();
  return ok(await getStudentRecognition(actor, (await ctx.params).id));
});
