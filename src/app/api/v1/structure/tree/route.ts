import { requireActor } from "@/lib/auth/session";
import { handle, ok } from "@/lib/errors/http";
import { getStructureTree } from "@/modules/institution";

export const GET = handle(async () => {
  const actor = await requireActor();
  return ok(await getStructureTree(actor));
});
