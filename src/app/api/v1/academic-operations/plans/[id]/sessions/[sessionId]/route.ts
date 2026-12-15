import { readDeletionConfirmation } from "@/lib/deletion";
import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { plannedSessionSchema, removePlannedSession, updatePlannedSession } from "@/modules/academic-operations";

type Ctx = RouteContext<"/api/v1/academic-operations/plans/[id]/sessions/[sessionId]">;

export const PATCH = handle(async (request: Request, ctx: Ctx) => {
  const actor = await requireActor();
  const { id, sessionId } = await ctx.params;
  return ok(await updatePlannedSession(actor, id, sessionId, parse(plannedSessionSchema, await readJson(request))));
});

export const DELETE = handle(async (request: Request, ctx: Ctx) => {
  const actor = await requireActor();
  const { id, sessionId } = await ctx.params;
  return ok(await removePlannedSession(actor, id, sessionId, await readDeletionConfirmation(request)));
});
