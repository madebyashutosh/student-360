import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { analyticsQuerySchema, getAttendanceAnalytics } from "@/modules/attendance";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  const params = Object.fromEntries(new URL(request.url).searchParams.entries());
  return ok(await getAttendanceAnalytics(actor, parse(analyticsQuerySchema, params)));
});
