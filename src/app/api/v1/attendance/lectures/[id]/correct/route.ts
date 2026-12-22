import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { correctLectureAttendance, lectureCorrectionSchema } from "@/modules/attendance";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/attendance/lectures/[id]/correct">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  return ok(await correctLectureAttendance(actor, id, parse(lectureCorrectionSchema, await readJson(request))));
});
