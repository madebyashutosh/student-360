import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { importValidateSchema, previewMarksImport } from "@/modules/academics";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/academics/imports/[id]/validate">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  const { mapping, replaceDrafts } = parse(importValidateSchema, await readJson(request));
  return ok(await previewMarksImport(actor, id, mapping, replaceDrafts));
});
