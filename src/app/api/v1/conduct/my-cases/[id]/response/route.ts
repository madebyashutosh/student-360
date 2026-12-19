import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { readMultipart } from "@/lib/storage";
import { MAX_RESPONSE_FILES, responseSchema, submitResponse } from "@/modules/conduct";

// Multipart: a `body` text field and up to three `file` attachments.
export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/conduct/my-cases/[id]/response">) => {
  const actor = await requireActor();
  const { fields, files } = await readMultipart(request, { maxFiles: MAX_RESPONSE_FILES });
  return ok(await submitResponse(actor, (await ctx.params).id, parse(responseSchema, { body: fields.body }), files), { status: 201 });
});
