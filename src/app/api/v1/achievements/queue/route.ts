import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { listVerificationQueue, queueQuerySchema } from "@/modules/events";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await listVerificationQueue(actor, parse(queueQuerySchema, Object.fromEntries(new URL(request.url).searchParams))));
});
