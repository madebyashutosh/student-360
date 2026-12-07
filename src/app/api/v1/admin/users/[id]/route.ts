import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getUserDetail, updateUser, updateUserSchema } from "@/modules/users";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/admin/users/[id]">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  return ok(await getUserDetail(actor, id));
});

export const PATCH = handle(async (request: Request, ctx: RouteContext<"/api/v1/admin/users/[id]">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  await updateUser(actor, id, parse(updateUserSchema, await readJson(request)));
  return ok({ id });
});
