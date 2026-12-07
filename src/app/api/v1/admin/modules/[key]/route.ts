import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { setModuleState, updateModuleSchema } from "@/modules/access";

export const PATCH = handle(async (request: Request, ctx: RouteContext<"/api/v1/admin/modules/[key]">) => {
  const actor = await requireActor();
  const { key } = await ctx.params;
  await setModuleState(actor, key, parse(updateModuleSchema, await readJson(request)));
  return ok({ key });
});
