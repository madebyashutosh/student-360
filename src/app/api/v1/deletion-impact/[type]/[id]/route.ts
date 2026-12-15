import { z } from "zod";
import { requireActor } from "@/lib/auth/session";
import { deletionTypeSchema } from "@/lib/deletion";
import { handle, ok, parse } from "@/lib/errors/http";
import { previewDeletion } from "@/modules/deletion";

const paramsSchema = z.object({ type: deletionTypeSchema, id: z.string().uuid() });
const querySchema = z.object({ parentId: z.string().uuid().optional() });

/** Impact of deleting a record, calculated server-side and authorized like the delete itself. */
export const GET = handle(async (request: Request, ctx: RouteContext<"/api/v1/deletion-impact/[type]/[id]">) => {
  const actor = await requireActor();
  const { type, id } = parse(paramsSchema, await ctx.params);
  const { parentId } = parse(querySchema, Object.fromEntries(new URL(request.url).searchParams));
  return ok(await previewDeletion(actor, type, id, parentId));
});
