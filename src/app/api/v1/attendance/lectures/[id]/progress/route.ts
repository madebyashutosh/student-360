import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { classProgressSchema, getClassProgress, saveClassProgress } from "@/modules/academic-operations";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/attendance/lectures/[id]/progress">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  return ok(await getClassProgress(actor, id));
});

export const PUT = handle(async (request: Request, ctx: RouteContext<"/api/v1/attendance/lectures/[id]/progress">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  return ok(await saveClassProgress(actor, id, parse(classProgressSchema, await readJson(request))));
});
