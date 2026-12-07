import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { performUserAction, userActionSchema } from "@/modules/users";

export const POST = handle(
  async (request: Request, ctx: RouteContext<"/api/v1/admin/users/[id]/actions">) => {
    const actor = await requireActor();
    const { id } = await ctx.params;
    const { action } = parse(userActionSchema, await readJson(request));
    return ok(await performUserAction(actor, id, action));
  },
);
