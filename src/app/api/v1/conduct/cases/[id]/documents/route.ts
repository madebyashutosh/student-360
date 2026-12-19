import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { readSingleUpload } from "@/lib/storage";
import { documentKindSchema, uploadDocument } from "@/modules/conduct";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/conduct/cases/[id]/documents">) => {
  const actor = await requireActor();
  const { file, fields } = await readSingleUpload(request);
  const kind = parse(documentKindSchema, fields.kind || undefined);
  return ok(await uploadDocument(actor, (await ctx.params).id, file, kind), { status: 201 });
});
