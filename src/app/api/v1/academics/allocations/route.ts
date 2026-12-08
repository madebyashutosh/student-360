import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { allocateSubjects, allocateSubjectsSchema } from "@/modules/academics";

export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await allocateSubjects(actor, parse(allocateSubjectsSchema, await readJson(request))), { status: 201 });
});
