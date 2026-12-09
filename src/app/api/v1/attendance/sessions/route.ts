import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { createSession, listSessions, sessionInputSchema, sessionListSchema } from "@/modules/attendance";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await listSessions(actor, parse(sessionListSchema, Object.fromEntries(new URL(request.url).searchParams))));
});

export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await createSession(actor, parse(sessionInputSchema, await readJson(request))), { status: 201 });
});
