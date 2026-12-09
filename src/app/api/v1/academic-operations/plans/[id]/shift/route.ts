import { z } from "zod";
import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { shiftPlan } from "@/modules/academic-operations";

const bodySchema = z.object({ apply: z.boolean().default(false) });

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/academic-operations/plans/[id]/shift">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  return ok(await shiftPlan(actor, id, parse(bodySchema, await readJson(request)).apply));
});
