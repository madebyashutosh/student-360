import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { closeCase, closeSchema } from "@/modules/conduct";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/conduct/cases/[id]/close">) => {
  const actor = await requireActor();
  return ok(await closeCase(actor, (await ctx.params).id, parse(closeSchema, await readJson(request).catch(() => ({})))));
});
