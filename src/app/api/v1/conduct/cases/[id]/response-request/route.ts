import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { requestResponse, responseRequestSchema } from "@/modules/conduct";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/conduct/cases/[id]/response-request">) => {
  const actor = await requireActor();
  return ok(await requestResponse(actor, (await ctx.params).id, parse(responseRequestSchema, await readJson(request))), { status: 201 });
});
