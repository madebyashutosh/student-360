import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { recognitionStatusSchema, setRecognitionStatus } from "@/modules/recognition";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/recognition/[id]/status">) => {
  const actor = await requireActor();
  return ok(await setRecognitionStatus(actor, (await ctx.params).id, parse(recognitionStatusSchema, await readJson(request))));
});
