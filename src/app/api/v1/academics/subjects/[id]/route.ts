import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { updateSubject, updateSubjectSchema } from "@/modules/academics";

export const PATCH = handle(async (request: Request, ctx: RouteContext<"/api/v1/academics/subjects/[id]">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  return ok(await updateSubject(actor, id, parse(updateSubjectSchema, await readJson(request))));
});
