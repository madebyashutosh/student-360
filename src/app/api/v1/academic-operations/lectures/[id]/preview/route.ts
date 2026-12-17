import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { lectureChangePreviewSchema, previewLectureChange } from "@/modules/academic-operations";

/** Dry run of a reschedule, restore, room or faculty change: conflicts and affected classes. Saves nothing. */
export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/academic-operations/lectures/[id]/preview">) => {
  const actor = await requireActor();
  return ok(await previewLectureChange(actor, (await ctx.params).id, parse(lectureChangePreviewSchema, await readJson(request))));
});
