import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { removeSectionSubtopic, sectionSubtopicPatchSchema, updateSectionSubtopic } from "@/modules/academic-operations";

type Ctx = RouteContext<"/api/v1/academic-operations/plans/[id]/teaching/subtopics/[subtopicId]">;

/** Edits a subtopic, including the planned lecture it belongs to. */
export const PATCH = handle(async (request: Request, ctx: Ctx) => {
  const actor = await requireActor();
  const { id, subtopicId } = await ctx.params;
  return ok(await updateSectionSubtopic(actor, id, subtopicId, parse(sectionSubtopicPatchSchema, await readJson(request))));
});

/** Removes the subtopic, or archives it when it has progress history. */
export const DELETE = handle(async (_request: Request, ctx: Ctx) => {
  const actor = await requireActor();
  const { id, subtopicId } = await ctx.params;
  return ok(await removeSectionSubtopic(actor, id, subtopicId));
});
