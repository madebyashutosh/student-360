import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { endAssignments, endAssignmentSchema } from "@/modules/mentoring";

export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await endAssignments(actor, parse(endAssignmentSchema, await readJson(request))));
});
