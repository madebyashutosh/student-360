import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getLectureForSubtopics, getLectureSubtopicOptions } from "@/modules/academic-operations";

/** Subtopics a faculty member can record for this lecture: those planned for it and every other subtopic of the syllabus. */
export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/academic-operations/lectures/[id]/teaching-subtopics">) => {
  const actor = await requireActor();
  return ok(await getLectureSubtopicOptions(actor, await getLectureForSubtopics((await ctx.params).id)));
});
