import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { attendanceFilterSchema, getAttendanceDashboard } from "@/modules/attendance";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  const filters = parse(attendanceFilterSchema, Object.fromEntries(new URL(request.url).searchParams));
  return ok(await getAttendanceDashboard(actor, filters));
});
