import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { markSchema, saveDraftMarks } from "@/modules/attendance";

/** Saves a draft. The session stays OPEN and nothing counts towards percentages. */
export const PUT = handle(async (request: Request, ctx: RouteContext<"/api/v1/attendance/sessions/[id]/marks">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  return ok(await saveDraftMarks(actor, id, parse(markSchema, await readJson(request))));
});
