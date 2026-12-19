import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { categorySchema, createConductCategory, listConductCategories } from "@/modules/conduct";

export const GET = handle(async () => ok(await listConductCategories(await requireActor())));

export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await createConductCategory(actor, parse(categorySchema, await readJson(request))), { status: 201 });
});
