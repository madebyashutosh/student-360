import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { categorySchema, createCategory, listCategories } from "@/modules/recognition";

export const GET = handle(async () => ok(await listCategories(await requireActor())));

export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await createCategory(actor, parse(categorySchema, await readJson(request))), { status: 201 });
});
