import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { caseUpdateSchema, getCase, updateReport } from "@/modules/conduct";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/conduct/cases/[id]">) => {
  const actor = await requireActor();
  return ok(await getCase(actor, (await ctx.params).id));
});

export const PATCH = handle(async (request: Request, ctx: RouteContext<"/api/v1/conduct/cases/[id]">) => {
  const actor = await requireActor();
  return ok(await updateReport(actor, (await ctx.params).id, parse(caseUpdateSchema, await readJson(request))));
});
