import { z } from "zod";
import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { listEligibleFaculty } from "@/modules/academic-operations";

const querySchema = z.object({ subjectId: z.string().uuid(), divisionId: z.string().uuid(), academicYear: z.string().trim().min(1).max(20) });

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await listEligibleFaculty(actor, parse(querySchema, Object.fromEntries(new URL(request.url).searchParams))));
});
