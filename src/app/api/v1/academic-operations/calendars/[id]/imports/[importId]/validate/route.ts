import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { importValidateSchema, validateImportCells } from "@/modules/academic-operations";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/academic-operations/calendars/[id]/imports/[importId]/validate">) => {
  const actor = await requireActor();
  const { id, importId } = await ctx.params;
  return ok(await validateImportCells(actor, id, importId, parse(importValidateSchema, await readJson(request)).cells));
});
