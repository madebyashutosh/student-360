import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { listOfferings, offeringListQuerySchema, offeringSchema, saveOffering } from "@/modules/subjects";

export const GET = handle(async (request: Request, ctx: RouteContext<"/api/v1/subjects/[id]/offerings">) => {
  const actor = await requireActor();
  const params = { ...Object.fromEntries(new URL(request.url).searchParams), subjectId: (await ctx.params).id, status: "all" };
  return ok(await listOfferings(actor, parse(offeringListQuerySchema, params)));
});

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/subjects/[id]/offerings">) => {
  const actor = await requireActor();
  return ok(await saveOffering(actor, (await ctx.params).id, parse(offeringSchema, await readJson(request))), { status: 201 });
});
