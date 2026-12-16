import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getSectionWeekly, saveSectionWeekly, sectionWeeklySchema } from "@/modules/academic-operations";

type Ctx = RouteContext<"/api/v1/academic-operations/calendars/[id]/sections/[sectionId]/weekly">;

export const GET = handle(async (_request: Request, ctx: Ctx) => {
  const actor = await requireActor();
  const { id, sectionId } = await ctx.params;
  return ok(await getSectionWeekly(actor, id, sectionId));
});

export const PUT = handle(async (request: Request, ctx: Ctx) => {
  const actor = await requireActor();
  const { id, sectionId } = await ctx.params;
  return ok(await saveSectionWeekly(actor, id, sectionId, parse(sectionWeeklySchema, await readJson(request))));
});
