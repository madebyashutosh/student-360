import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getAttendanceFilterOptions, getAttendanceOptions } from "@/modules/attendance";

export const GET = handle(async () => {
  const actor = await requireActor();
  const [entry, filters] = await Promise.all([getAttendanceOptions(actor), getAttendanceFilterOptions(actor)]);
  return ok({ entry, filters });
});
