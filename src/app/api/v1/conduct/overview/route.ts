import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getConductOverview, overviewFilterSchema } from "@/modules/conduct";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await getConductOverview(actor, parse(overviewFilterSchema, Object.fromEntries(new URL(request.url).searchParams))));
});
