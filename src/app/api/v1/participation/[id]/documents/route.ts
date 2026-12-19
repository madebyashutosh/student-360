import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { uploadDocument } from "@/modules/events";
import { readUpload } from "@/modules/events/upload";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/participation/[id]/documents">) => {
  const actor = await requireActor();
  const { kind, file } = await readUpload(request);
  return ok(await uploadDocument(actor, { type: "PARTICIPATION", id: (await ctx.params).id }, kind, file), { status: 201 });
});
