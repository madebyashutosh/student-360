import { z } from "zod";
import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { alertConfigSchema, getAlertConfig, saveAlertConfig } from "@/modules/academic-operations";

const querySchema = z.object({ departmentId: z.string().uuid().optional() });

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  const { departmentId } = parse(querySchema, Object.fromEntries(new URL(request.url).searchParams));
  return ok(await getAlertConfig(actor, departmentId));
});

export const PUT = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await saveAlertConfig(actor, parse(alertConfigSchema, await readJson(request))));
});
