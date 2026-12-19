import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { actionSchema, recordAction } from "@/modules/conduct";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/conduct/cases/[id]/action">) => {
  const actor = await requireActor();
  return ok(await recordAction(actor, (await ctx.params).id, parse(actionSchema, await readJson(request))), { status: 201 });
});
