import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { searchEvents } from "@/modules/events";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  const q = new URL(request.url).searchParams.get("q")?.trim().slice(0, 100) || undefined;
  return ok(await searchEvents(actor, q));
});
