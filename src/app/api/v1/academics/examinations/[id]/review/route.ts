import { z } from "zod";
import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { reviewExamination } from "@/modules/academics";

export const GET = handle(async (request: Request, ctx: RouteContext<"/api/v1/academics/examinations/[id]/review">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  const { importId } = parse(z.object({ importId: z.string().uuid().optional() }), Object.fromEntries(new URL(request.url).searchParams));
  return ok(await reviewExamination(actor, id, importId));
});
