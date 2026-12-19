import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { deleteRecognition, getRecognition, recognitionUpdateSchema, updateRecognition } from "@/modules/recognition";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/recognition/[id]">) => {
  const actor = await requireActor();
  return ok(await getRecognition(actor, (await ctx.params).id));
});

export const PATCH = handle(async (request: Request, ctx: RouteContext<"/api/v1/recognition/[id]">) => {
  const actor = await requireActor();
  return ok(await updateRecognition(actor, (await ctx.params).id, parse(recognitionUpdateSchema, await readJson(request))));
});

export const DELETE = handle(async (_request: Request, ctx: RouteContext<"/api/v1/recognition/[id]">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  await deleteRecognition(actor, id);
  return ok({ id });
});
