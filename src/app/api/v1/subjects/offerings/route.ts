import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { listOfferings, offeringListQuerySchema } from "@/modules/subjects";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await listOfferings(actor, parse(offeringListQuerySchema, Object.fromEntries(new URL(request.url).searchParams))));
});
