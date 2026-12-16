import { z } from "zod";
import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { generateDraft, generateSchema, getDraft } from "@/modules/academic-operations";

const querySchema = z.object({ calendarId: z.string().uuid(), sectionId: z.string().uuid().optional() });

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  const { calendarId, sectionId } = parse(querySchema, Object.fromEntries(new URL(request.url).searchParams));
  return ok(await getDraft(actor, calendarId, sectionId));
});

export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await generateDraft(actor, parse(generateSchema, await readJson(request))), { status: 201 });
});
