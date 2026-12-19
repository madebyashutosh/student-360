import { z } from "zod";
import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { uuidSchema } from "@/lib/validation/common";
import { VERIFICATION_MODULE_KEYS, getVerificationHistory } from "@/modules/verification";

const paramsSchema = z.object({ module: z.enum(VERIFICATION_MODULE_KEYS), id: uuidSchema });

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/verification/[module]/[id]/history">) => {
  const actor = await requireActor();
  const { module, id } = parse(paramsSchema, await ctx.params);
  return ok(await getVerificationHistory(actor, module, id));
});
