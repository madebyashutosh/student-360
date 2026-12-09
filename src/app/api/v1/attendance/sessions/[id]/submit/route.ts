import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { markSchema, submitSession } from "@/modules/attendance";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/attendance/sessions/[id]/submit">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  return ok(await submitSession(actor, id, parse(markSchema, await readJson(request))));
});
