import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { markLectureAttendance, markSchema } from "@/modules/attendance";

// Marks attendance for one of the caller's own timetable classes; the class itself is never created or edited here.
export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/attendance/lectures/[id]/draft">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  return ok(await markLectureAttendance(actor, id, parse(markSchema, await readJson(request)), false));
});
