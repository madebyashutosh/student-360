import { requireActor } from "@/lib/auth/session";
import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { reassignDivision, reassignDivisionSchema } from "@/modules/students";

export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await reassignDivision(actor, parse(reassignDivisionSchema, await readJson(request))));
});
