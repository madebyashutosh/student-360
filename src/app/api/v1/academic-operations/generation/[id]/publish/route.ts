import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { previewPublish, publishDraft, publishSchema } from "@/modules/academic-operations";

type Ctx = RouteContext<"/api/v1/academic-operations/generation/[id]/publish">;

/** What publishing would do right now, with the draft revalidated against current bookings. */
export const GET = handle(async (_request: Request, ctx: Ctx) => {
  const actor = await requireActor();
  return ok(await previewPublish(actor, (await ctx.params).id));
});

export const POST = handle(async (request: Request, ctx: Ctx) => {
  const actor = await requireActor();
  const body = await request.json().catch(() => ({}));
  return ok(await publishDraft(actor, (await ctx.params).id, parse(publishSchema, body)));
});
