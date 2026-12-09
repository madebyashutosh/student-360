import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { cancelLecture, cancelPreviewSchema, cancelSchema, previewCancel } from "@/modules/academic-operations";

type Ctx = RouteContext<"/api/v1/academic-operations/lectures/[id]/cancel">;

/** Dry-run of the change a cancellation would cause. */
export const GET = handle(async (request: Request, ctx: Ctx) => {
  const actor = await requireActor();
  const { resolution } = parse(cancelPreviewSchema, Object.fromEntries(new URL(request.url).searchParams));
  return ok(await previewCancel(actor, (await ctx.params).id, resolution));
});

export const POST = handle(async (request: Request, ctx: Ctx) => {
  const actor = await requireActor();
  return ok(await cancelLecture(actor, (await ctx.params).id, parse(cancelSchema, await readJson(request))));
});
