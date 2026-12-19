import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { caseCreateSchema, caseListSchema, listCases, reportIncident } from "@/modules/conduct";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await listCases(actor, parse(caseListSchema, Object.fromEntries(new URL(request.url).searchParams))));
});

export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await reportIncident(actor, parse(caseCreateSchema, await readJson(request))), { status: 201 });
});
