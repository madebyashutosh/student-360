import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { readSingleUpload } from "@/lib/storage";
import { uploadDocument } from "@/modules/recognition";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/recognition/[id]/documents">) => {
  const actor = await requireActor();
  const { file } = await readSingleUpload(request);
  return ok(await uploadDocument(actor, (await ctx.params).id, file), { status: 201 });
});
