import { readDeletionConfirmation } from "@/lib/deletion";
import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { deleteSubject, getSubjectDetail, updateSubjectDetails, updateSubjectDetailsSchema } from "@/modules/subjects";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/subjects/[id]">) => {
  const actor = await requireActor();
  return ok(await getSubjectDetail(actor, (await ctx.params).id));
});

export const PATCH = handle(async (request: Request, ctx: RouteContext<"/api/v1/subjects/[id]">) => {
  const actor = await requireActor();
  return ok(await updateSubjectDetails(actor, (await ctx.params).id, parse(updateSubjectDetailsSchema, await readJson(request))));
});

export const DELETE = handle(async (request: Request, ctx: RouteContext<"/api/v1/subjects/[id]">) => {
  const actor = await requireActor();
  await deleteSubject(actor, (await ctx.params).id, await readDeletionConfirmation(request));
  return ok({ deleted: true });
});
