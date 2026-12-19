import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { createIntervention, interventionInputSchema, interventionListSchema, listInterventions } from "@/modules/mentoring";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await listInterventions(actor, parse(interventionListSchema, Object.fromEntries(new URL(request.url).searchParams))));
});

export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await createIntervention(actor, parse(interventionInputSchema, await readJson(request))), { status: 201 });
});
