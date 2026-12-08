import { z } from "zod";
import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { createSubject, listSubjects, subjectSchema } from "@/modules/academics";

const querySchema = z.object({
  departmentId: z.string().uuid().optional(),
  semester: z.coerce.number().int().min(1).max(12).optional(),
});

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  const params = Object.fromEntries(new URL(request.url).searchParams);
  return ok(await listSubjects(actor, parse(querySchema, params)));
});

export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await createSubject(actor, parse(subjectSchema, await readJson(request))), { status: 201 });
});
