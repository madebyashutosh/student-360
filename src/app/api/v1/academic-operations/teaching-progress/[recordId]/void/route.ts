import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { voidProgressRecord, voidProgressSchema } from "@/modules/academic-operations";

/** Explicit, audited correction of a faculty progress record. The record is voided, never edited. */
export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/academic-operations/teaching-progress/[recordId]/void">) => {
  const actor = await requireActor();
  return ok(await voidProgressRecord(actor, (await ctx.params).recordId, parse(voidProgressSchema, await readJson(request)).reason));
});
