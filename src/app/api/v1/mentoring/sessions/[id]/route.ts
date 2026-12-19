import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getSession, sessionUpdateSchema, updateSession } from "@/modules/mentoring";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/mentoring/sessions/[id]">) => {
  const actor = await requireActor();
  return ok(await getSession(actor, (await ctx.params).id));
});

export const PATCH = handle(async (request: Request, ctx: RouteContext<"/api/v1/mentoring/sessions/[id]">) => {
  const actor = await requireActor();
  return ok(await updateSession(actor, (await ctx.params).id, parse(sessionUpdateSchema, await readJson(request))));
});
