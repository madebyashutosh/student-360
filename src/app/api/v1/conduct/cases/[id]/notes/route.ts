import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { addNote, noteSchema } from "@/modules/conduct";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/conduct/cases/[id]/notes">) => {
  const actor = await requireActor();
  return ok(await addNote(actor, (await ctx.params).id, parse(noteSchema, await readJson(request))), { status: 201 });
});
