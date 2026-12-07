import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { bulkActionSchema, performBulkAction } from "@/modules/users";

export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await performBulkAction(actor, parse(bulkActionSchema, await readJson(request))));
});
