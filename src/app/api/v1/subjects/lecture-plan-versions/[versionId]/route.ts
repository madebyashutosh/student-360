import { readDeletionConfirmation } from "@/lib/deletion";
import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { discardDraft, getVersion, updateVersion, versionContentSchema } from "@/modules/subjects";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/subjects/lecture-plan-versions/[versionId]">) => {
  const actor = await requireActor();
  return ok(await getVersion(actor, (await ctx.params).versionId));
});

/** Edits a draft. Published and archived versions answer 409. */
export const PATCH = handle(async (request: Request, ctx: RouteContext<"/api/v1/subjects/lecture-plan-versions/[versionId]">) => {
  const actor = await requireActor();
  return ok(await updateVersion(actor, (await ctx.params).versionId, parse(versionContentSchema, await readJson(request))));
});

export const DELETE = handle(async (request: Request, ctx: RouteContext<"/api/v1/subjects/lecture-plan-versions/[versionId]">) => {
  const actor = await requireActor();
  await discardDraft(actor, (await ctx.params).versionId, await readDeletionConfirmation(request));
  return ok({ deleted: true });
});
