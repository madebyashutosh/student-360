import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getSectionDates, saveSectionDates, sectionDatesSchema } from "@/modules/academic-operations";

type Ctx = RouteContext<"/api/v1/academic-operations/calendars/[id]/sections">;

export const GET = handle(async (_request: Request, ctx: Ctx) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  return ok(await getSectionDates(actor, id));
});

export const PUT = handle(async (request: Request, ctx: Ctx) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  return ok(await saveSectionDates(actor, id, parse(sectionDatesSchema, await readJson(request))));
});
