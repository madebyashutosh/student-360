import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { calendarSchema, listCalendars, saveCalendar } from "@/modules/academic-operations";

export const GET = handle(async () => ok(await listCalendars(await requireActor())));

export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await saveCalendar(actor, parse(calendarSchema, await readJson(request))));
});
