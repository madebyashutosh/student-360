import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { addPlannedSessions, addPlannedSessionsSchema, reorderPlannedSessions, reorderSchema } from "@/modules/academic-operations";

type Ctx = RouteContext<"/api/v1/academic-operations/plans/[id]/sessions">;

export const POST = handle(async (request: Request, ctx: Ctx) => {
  const actor = await requireActor();
  const body = parse(addPlannedSessionsSchema, await readJson(request));
  return ok(await addPlannedSessions(actor, (await ctx.params).id, body.sessions, body.position), { status: 201 });
});

export const PUT = handle(async (request: Request, ctx: Ctx) => {
  const actor = await requireActor();
  const body = parse(reorderSchema, await readJson(request));
  return ok(await reorderPlannedSessions(actor, (await ctx.params).id, body.order));
});
