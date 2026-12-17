import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { placeRequiredClass, requiredClassSchema } from "@/modules/academic-operations";

/** Places a required class: a planned session without a lecture, or a new lecture added to the plan's demand. */
export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await placeRequiredClass(actor, parse(requiredClassSchema, await readJson(request))), { status: 201 });
});
