import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { commitMarksImport, importCommitSchema } from "@/modules/academics";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/academics/imports/[id]/commit">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  const { mapping, replaceDrafts } = parse(importCommitSchema, await readJson(request));
  return ok(await commitMarksImport(actor, id, mapping, replaceDrafts));
});
