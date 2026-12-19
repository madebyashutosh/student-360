import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { addParticipants, addParticipantsSchema, listParticipation, participationListSchema } from "@/modules/events";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await listParticipation(actor, parse(participationListSchema, Object.fromEntries(new URL(request.url).searchParams))));
});

export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await addParticipants(actor, parse(addParticipantsSchema, await readJson(request))), { status: 201 });
});
