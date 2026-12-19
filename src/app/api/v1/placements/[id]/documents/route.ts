import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { uploadDocument } from "@/modules/placements";
import { readUpload } from "@/modules/placements/upload";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/placements/[id]/documents">) => {
  const actor = await requireActor();
  const file = await readUpload(request);
  return ok(await uploadDocument(actor, (await ctx.params).id, file), { status: 201 });
});
