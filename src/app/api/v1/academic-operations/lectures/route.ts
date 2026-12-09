import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { createExtraClass, extraClassSchema, filterSchema, listLectures } from "@/modules/academic-operations";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await listLectures(actor, parse(filterSchema, Object.fromEntries(new URL(request.url).searchParams))));
});

export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await createExtraClass(actor, parse(extraClassSchema, await readJson(request))), { status: 201 });
});
