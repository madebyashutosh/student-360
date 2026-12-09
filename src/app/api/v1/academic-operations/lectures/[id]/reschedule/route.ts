import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { rescheduleLecture, rescheduleSchema } from "@/modules/academic-operations";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/academic-operations/lectures/[id]/reschedule">) => {
  const actor = await requireActor();
  return ok(await rescheduleLecture(actor, (await ctx.params).id, parse(rescheduleSchema, await readJson(request))));
});
