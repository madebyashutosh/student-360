import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { draftMoveSchema, draftRemoveSchema, moveDraftEntry, removeDraftEntry } from "@/modules/academic-operations";

type Ctx = RouteContext<"/api/v1/academic-operations/generation/[id]/entries/[sessionId]">;

/** Moves one draft entry; the new placement is validated like any booking. */
export const PATCH = handle(async (request: Request, ctx: Ctx) => {
  const actor = await requireActor();
  const { id, sessionId } = await ctx.params;
  return ok(await moveDraftEntry(actor, id, sessionId, parse(draftMoveSchema, await readJson(request))));
});

/** Removes one entry from the draft; the session is reported as unscheduled with the reason. */
export const DELETE = handle(async (request: Request, ctx: Ctx) => {
  const actor = await requireActor();
  const { id, sessionId } = await ctx.params;
  return ok(await removeDraftEntry(actor, id, sessionId, parse(draftRemoveSchema, await readJson(request))));
});
