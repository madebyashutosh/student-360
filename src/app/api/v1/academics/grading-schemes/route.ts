import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { gradingSchemeSchema, listGradingSchemes, saveGradingScheme } from "@/modules/academics";

export const GET = handle(async () => ok(await listGradingSchemes(await requireActor())));

export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  await saveGradingScheme(actor, parse(gradingSchemeSchema, await readJson(request)));
  return ok({ saved: true }, { status: 201 });
});
