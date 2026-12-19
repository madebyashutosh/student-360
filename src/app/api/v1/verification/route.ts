import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getVerificationOverview, verificationFilterSchema } from "@/modules/verification";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await getVerificationOverview(actor, parse(verificationFilterSchema, Object.fromEntries(new URL(request.url).searchParams))));
});
