import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { removeSectionTopic, sectionTopicPatchSchema, updateSectionTopic } from "@/modules/academic-operations";

type Ctx = RouteContext<"/api/v1/academic-operations/plans/[id]/teaching/topics/[topicId]">;

export const PATCH = handle(async (request: Request, ctx: Ctx) => {
  const actor = await requireActor();
  const { id, topicId } = await ctx.params;
  return ok(await updateSectionTopic(actor, id, topicId, parse(sectionTopicPatchSchema, await readJson(request))));
});

/** Removes the topic, or archives it when it has teaching progress. */
export const DELETE = handle(async (_request: Request, ctx: Ctx) => {
  const actor = await requireActor();
  const { id, topicId } = await ctx.params;
  return ok(await removeSectionTopic(actor, id, topicId));
});
