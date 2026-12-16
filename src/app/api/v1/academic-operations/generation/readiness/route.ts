import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getReadiness, readinessSchema } from "@/modules/academic-operations";

/** A dry run of generation for a calendar (optionally some sections): blockers, warnings and the forecast. Saves nothing. */
export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await getReadiness(actor, parse(readinessSchema, await readJson(request))));
});
