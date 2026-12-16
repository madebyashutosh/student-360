import { z } from "zod";
import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { listDrafts } from "@/modules/academic-operations";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  const { calendarId } = parse(z.object({ calendarId: z.string().uuid() }), Object.fromEntries(new URL(request.url).searchParams));
  return ok(await listDrafts(actor, calendarId));
});
