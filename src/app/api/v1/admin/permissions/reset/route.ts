import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { resetPresetSchema, resetRolePreset } from "@/modules/access";

export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  const { role } = parse(resetPresetSchema, await readJson(request));
  await resetRolePreset(actor, role);
  return ok({ role });
});
