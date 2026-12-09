import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { filterSchema, getOverview } from "@/modules/academic-operations";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await getOverview(actor, parse(filterSchema, Object.fromEntries(new URL(request.url).searchParams))));
});
