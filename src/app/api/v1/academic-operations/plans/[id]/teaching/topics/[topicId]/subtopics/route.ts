import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { addSectionSubtopic, sectionSubtopicSchema } from "@/modules/academic-operations";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/academic-operations/plans/[id]/teaching/topics/[topicId]/subtopics">) => {
  const actor = await requireActor();
  const { id, topicId } = await ctx.params;
  return ok(await addSectionSubtopic(actor, id, topicId, parse(sectionSubtopicSchema, await readJson(request))), { status: 201 });
});
