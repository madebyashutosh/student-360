import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { completeLecture, completeSchema } from "@/modules/academic-operations";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/academic-operations/lectures/[id]/complete">) => {
  const actor = await requireActor();
  const body = parse(completeSchema, await readJson(request));
  const input = { actualDate: body.actualDate, actualTopic: body.actualTopic, remarks: body.remarks, attendanceSessionId: body.attendanceSessionId, taughtSubtopics: body.taughtSubtopics, noSyllabusTopic: body.noSyllabusTopic };
  return ok(await completeLecture(actor, (await ctx.params).id, input));
});
