import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { deallocateSchema, removeAllocation } from "@/modules/academics";

export const DELETE = handle(async (_request: Request, ctx: RouteContext<"/api/v1/academics/allocations/[id]">) => {
  const actor = await requireActor();
  const { allocationId } = parse(deallocateSchema, { allocationId: (await ctx.params).id });
  await removeAllocation(actor, allocationId);
  return ok({ id: allocationId });
});
