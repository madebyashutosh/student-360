import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { createEvent, eventInputSchema, eventListSchema, listEvents } from "@/modules/events";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await listEvents(actor, parse(eventListSchema, Object.fromEntries(new URL(request.url).searchParams))));
});

export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await createEvent(actor, parse(eventInputSchema, await readJson(request))), { status: 201 });
});
