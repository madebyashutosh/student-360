import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { addSectionTopic, sectionTopicSchema } from "@/modules/academic-operations";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/academic-operations/plans/[id]/teaching/topics">) => {
  const actor = await requireActor();
  return ok(await addSectionTopic(actor, (await ctx.params).id, parse(sectionTopicSchema, await readJson(request))), { status: 201 });
});
