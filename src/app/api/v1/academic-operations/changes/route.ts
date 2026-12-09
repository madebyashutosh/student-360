import { z } from "zod";
import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { listChanges } from "@/modules/academic-operations";

const querySchema = z.object({ planId: z.string().uuid().optional(), lectureId: z.string().uuid().optional() });

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  const { planId, lectureId } = parse(querySchema, Object.fromEntries(new URL(request.url).searchParams));
  return ok(await listChanges(actor, { planIds: planId ? [planId] : undefined, lectureId }));
});
