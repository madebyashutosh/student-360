import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getPermissionMatrix, setRolePermission, setRolePermissionSchema } from "@/modules/access";

export const GET = handle(async () => {
  const actor = await requireActor();
  return ok(await getPermissionMatrix(actor));
});

export const PUT = handle(async (request: Request) => {
  const actor = await requireActor();
  await setRolePermission(actor, parse(setRolePermissionSchema, await readJson(request)));
  return ok({ updated: true });
});
