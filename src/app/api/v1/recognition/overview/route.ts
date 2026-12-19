import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getRecognitionOverview, overviewFilterSchema } from "@/modules/recognition";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await getRecognitionOverview(actor, parse(overviewFilterSchema, Object.fromEntries(new URL(request.url).searchParams))));
});
