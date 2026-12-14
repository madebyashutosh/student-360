import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { createSubjectSchema, createSubject, listCatalogue, subjectListQuerySchema } from "@/modules/subjects";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await listCatalogue(actor, parse(subjectListQuerySchema, Object.fromEntries(new URL(request.url).searchParams))));
});

export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await createSubject(actor, parse(createSubjectSchema, await readJson(request))), { status: 201 });
});
