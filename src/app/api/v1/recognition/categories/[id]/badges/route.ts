import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { badgeSchema, createBadge } from "@/modules/recognition";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/recognition/categories/[id]/badges">) => {
  const actor = await requireActor();
  return ok(await createBadge(actor, (await ctx.params).id, parse(badgeSchema, await readJson(request))), { status: 201 });
});
