import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getPlacementOverview, overviewFilterSchema } from "@/modules/placements";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await getPlacementOverview(actor, parse(overviewFilterSchema, Object.fromEntries(new URL(request.url).searchParams))));
});
