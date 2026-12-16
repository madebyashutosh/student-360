import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { facultyUnavailabilitySchema, removeFacultyUnavailability, saveFacultyUnavailability } from "@/modules/academic-operations";

type Ctx = RouteContext<"/api/v1/academic-operations/faculty-unavailability/[id]">;

export const PUT = handle(async (request: Request, ctx: Ctx) => {
  const actor = await requireActor();
  return ok(await saveFacultyUnavailability(actor, parse(facultyUnavailabilitySchema, await readJson(request)), (await ctx.params).id));
});

export const DELETE = handle(async (_request: Request, ctx: Ctx) => {
  const actor = await requireActor();
  await removeFacultyUnavailability(actor, (await ctx.params).id);
  return ok({ removed: true });
});
