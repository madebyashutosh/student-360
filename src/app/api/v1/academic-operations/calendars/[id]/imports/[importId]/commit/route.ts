import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { commitCalendarImport, importCommitSchema } from "@/modules/academic-operations";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/academic-operations/calendars/[id]/imports/[importId]/commit">) => {
  const actor = await requireActor();
  const { id, importId } = await ctx.params;
  return ok(await commitCalendarImport(actor, id, importId, parse(importCommitSchema, await readJson(request))));
});
