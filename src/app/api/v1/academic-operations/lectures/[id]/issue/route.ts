import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { issueSchema, reportLectureIssue } from "@/modules/academic-operations";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/academic-operations/lectures/[id]/issue">) => {
  const actor = await requireActor();
  return ok(await reportLectureIssue(actor, (await ctx.params).id, parse(issueSchema, await readJson(request)).note));
});
