import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { academicFilterSchema, getAcademicDashboard } from "@/modules/academics";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  const params = Object.fromEntries(new URL(request.url).searchParams);
  return ok(await getAcademicDashboard(actor, parse(academicFilterSchema, params)));
});
