import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { facultyPreviewSchema, previewPlanFacultyChange } from "@/modules/academic-operations";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/academic-operations/plans/[id]/faculty-preview">) => {
  const actor = await requireActor();
  return ok(await previewPlanFacultyChange(actor, (await ctx.params).id, parse(facultyPreviewSchema, await readJson(request)).facultyId));
});
