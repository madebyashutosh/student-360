import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { placementPreviewSchema, previewPlacement } from "@/modules/academic-operations";

/** Dry run of putting a class on a date and slot: conflicts and problems, nothing saved. */
export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await previewPlacement(actor, parse(placementPreviewSchema, await readJson(request))));
});
