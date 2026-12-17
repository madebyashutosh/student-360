import { z } from "zod";
import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { filterSchema, getTimetable } from "@/modules/academic-operations";

const rangeSchema = z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const { from, to } = parse(rangeSchema, params);
  return ok(await getTimetable(actor, parse(filterSchema, params), { start: from, end: to }));
});
