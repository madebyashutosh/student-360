import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { createPlacement, listPlacements, placementCreateSchema, placementListSchema } from "@/modules/placements";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await listPlacements(actor, parse(placementListSchema, Object.fromEntries(new URL(request.url).searchParams))));
});

export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await createPlacement(actor, parse(placementCreateSchema, await readJson(request))), { status: 201 });
});
