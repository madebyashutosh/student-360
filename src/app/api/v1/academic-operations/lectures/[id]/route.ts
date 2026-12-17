import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getLectureDetail } from "@/modules/academic-operations";

/** One class with its history, syllabus link and the actions the caller may take. */
export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/academic-operations/lectures/[id]">) => {
  const actor = await requireActor();
  return ok(await getLectureDetail(actor, (await ctx.params).id));
});
