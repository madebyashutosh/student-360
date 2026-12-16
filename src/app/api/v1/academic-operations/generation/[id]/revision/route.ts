import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { generateRevision, revisionSchema } from "@/modules/academic-operations";

/** A draft that follows a published timetable and schedules only the sessions that still have no lecture. */
export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/academic-operations/generation/[id]/revision">) => {
  const actor = await requireActor();
  return ok(await generateRevision(actor, { basedOnId: (await ctx.params).id, ...parse(revisionSchema, await readJson(request)) }), { status: 201 });
});
