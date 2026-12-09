import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { correctRecord, correctionSchema } from "@/modules/attendance";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/attendance/sessions/[id]/corrections">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  return ok(await correctRecord(actor, id, parse(correctionSchema, await readJson(request))), { status: 201 });
});
