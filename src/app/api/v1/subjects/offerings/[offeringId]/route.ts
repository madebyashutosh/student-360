import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { archiveOffering, removeOffering } from "@/modules/subjects";

/** Archives the offering. */
export const PATCH = handle(async (_request: Request, ctx: RouteContext<"/api/v1/subjects/offerings/[offeringId]">) => {
  const actor = await requireActor();
  await archiveOffering(actor, (await ctx.params).offeringId);
  return ok({ archived: true });
});

/** Removes an already archived offering. */
export const DELETE = handle(async (_request: Request, ctx: RouteContext<"/api/v1/subjects/offerings/[offeringId]">) => {
  const actor = await requireActor();
  await removeOffering(actor, (await ctx.params).offeringId);
  return ok({ deleted: true });
});
