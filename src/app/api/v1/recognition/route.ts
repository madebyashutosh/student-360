import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { createRecognition, listRecognitions, recognitionCreateSchema, recognitionListSchema } from "@/modules/recognition";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await listRecognitions(actor, parse(recognitionListSchema, Object.fromEntries(new URL(request.url).searchParams))));
});

export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await createRecognition(actor, parse(recognitionCreateSchema, await readJson(request))), { status: 201 });
});
