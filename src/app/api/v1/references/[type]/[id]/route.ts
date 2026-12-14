import { requireActor } from "@/lib/auth/session";
import { handle, ok } from "@/lib/errors/http";
import { getReferences } from "@/modules/references";

/** Contextual relationships of one entity. `?kind=` qualifies structure entities and `?action=` permissions. */
export const GET = handle(async (request: Request, ctx: RouteContext<"/api/v1/references/[type]/[id]">) => {
  const actor = await requireActor();
  const { type, id } = await ctx.params;
  const url = new URL(request.url);
  return ok(await getReferences(actor, type, id, url.searchParams.get("kind") ?? url.searchParams.get("action") ?? undefined));
});
