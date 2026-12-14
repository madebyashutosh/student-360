import { requireActor } from "@/lib/auth/session";
import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { reassignSection, reassignSectionSchema } from "@/modules/students";

export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await reassignSection(actor, parse(reassignSectionSchema, await readJson(request))));
});
