import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { createPlan, filterSchema, listPlans, planSchema } from "@/modules/academic-operations";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  const filter = parse(filterSchema, Object.fromEntries(new URL(request.url).searchParams));
  return ok(await listPlans(actor, filter));
});

export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await createPlan(actor, parse(planSchema, await readJson(request))), { status: 201 });
});
