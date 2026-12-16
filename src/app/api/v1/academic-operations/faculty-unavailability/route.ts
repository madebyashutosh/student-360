import { z } from "zod";
import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { facultyUnavailabilitySchema, listFacultyUnavailability, saveFacultyUnavailability } from "@/modules/academic-operations";

const querySchema = z.object({ facultyId: z.string().optional(), from: z.string().optional(), to: z.string().optional() });

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await listFacultyUnavailability(actor, parse(querySchema, Object.fromEntries(new URL(request.url).searchParams))));
});

export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await saveFacultyUnavailability(actor, parse(facultyUnavailabilitySchema, await readJson(request))), { status: 201 });
});
