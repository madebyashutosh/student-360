import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getStudentEvents, studentEventsFilterSchema } from "@/modules/events";

export const GET = handle(async (request: Request, ctx: RouteContext<"/api/v1/students/[id]/events">) => {
  const actor = await requireActor();
  const filter = parse(studentEventsFilterSchema, Object.fromEntries(new URL(request.url).searchParams));
  return ok(await getStudentEvents(actor, (await ctx.params).id, filter));
});
