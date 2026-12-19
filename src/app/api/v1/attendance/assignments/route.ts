import { z } from "zod";
import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { assignFaculty, assignmentSchema, listFaculty, listManagedAssignments } from "@/modules/attendance";

// The URL is kept for compatibility; the feature is owned by Subject Management (Manage action) and authorized there.
const filterSchema = z.object({
  academicYear: z.string().trim().min(1).optional().catch(undefined),
  programId: z.string().uuid().optional().catch(undefined),
  sectionId: z.string().uuid().optional().catch(undefined),
  subjectId: z.string().uuid().optional().catch(undefined),
  facultyId: z.string().min(1).optional().catch(undefined),
  semester: z.coerce.number().int().min(1).max(99).optional().catch(undefined),
});

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  const filter = parse(filterSchema, Object.fromEntries(new URL(request.url).searchParams));
  const [assignments, faculty] = await Promise.all([listManagedAssignments(actor, filter), listFaculty(actor)]);
  return ok({ assignments, faculty });
});

export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await assignFaculty(actor, parse(assignmentSchema, await readJson(request))), { status: 201 });
});
