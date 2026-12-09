import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { setLectureStatus, statusSchema } from "@/modules/academic-operations";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/academic-operations/lectures/[id]/status">) => {
  const actor = await requireActor();
  return ok(await setLectureStatus(actor, (await ctx.params).id, parse(statusSchema, await readJson(request))));
});
