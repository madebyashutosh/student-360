import { z } from "zod";
import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { listThresholds, saveThreshold, thresholdSchema } from "@/modules/attendance";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  const { history } = parse(z.object({ history: z.enum(["true", "false"]).default("false") }), Object.fromEntries(new URL(request.url).searchParams));
  return ok(await listThresholds(actor, { history: history === "true" }));
});

export const PUT = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await saveThreshold(actor, parse(thresholdSchema, await readJson(request))));
});
