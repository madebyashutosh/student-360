import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getSubjectDetail } from "@/modules/subjects";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/subjects/[id]/usage">) => {
  const actor = await requireActor();
  const { usage, archiveBlocker, deleteBlocker } = await getSubjectDetail(actor, (await ctx.params).id);
  return ok({ usage, archiveBlocker, deleteBlocker });
});
