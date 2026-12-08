import { z } from "zod";
import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { unpublishSchema, withdrawResults } from "@/modules/academics";

const bodySchema = unpublishSchema.extend({ importId: z.string().uuid().optional() });

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/academics/examinations/[id]/withdraw">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  const { reason, importId } = parse(bodySchema, await readJson(request));
  return ok(await withdrawResults(actor, id, reason, { importId }));
});
