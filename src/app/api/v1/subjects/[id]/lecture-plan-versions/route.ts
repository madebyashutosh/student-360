import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { createVersion, createVersionSchema, listVersions } from "@/modules/subjects";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/subjects/[id]/lecture-plan-versions">) => {
  const actor = await requireActor();
  return ok(await listVersions(actor, (await ctx.params).id));
});

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/subjects/[id]/lecture-plan-versions">) => {
  const actor = await requireActor();
  return ok(await createVersion(actor, (await ctx.params).id, parse(createVersionSchema, await readJson(request))), { status: 201 });
});
