import { z } from "zod";
import { semesterNumber } from "@/modules/institution";
import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { createExamination, examinationSchema, listExaminations } from "@/modules/academics";

const querySchema = z.object({
  departmentId: z.string().uuid().optional(),
  programId: z.string().uuid().optional(),
  admissionYear: z.coerce.number().int().optional(),
  semester: semesterNumber.optional(),
});

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  const params = Object.fromEntries(new URL(request.url).searchParams);
  return ok(await listExaminations(actor, parse(querySchema, params)));
});

export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await createExamination(actor, parse(examinationSchema, await readJson(request))), { status: 201 });
});
