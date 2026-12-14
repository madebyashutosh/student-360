import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { listPlanVersions, planListQuerySchema } from "@/modules/subjects";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await listPlanVersions(actor, parse(planListQuerySchema, Object.fromEntries(new URL(request.url).searchParams))));
});
