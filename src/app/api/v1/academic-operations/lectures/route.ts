import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { createExtraClass, extraClassSchema } from "@/modules/academic-operations";

export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await createExtraClass(actor, parse(extraClassSchema, await readJson(request))), { status: 201 });
});
