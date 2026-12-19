import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { assignMentor, assignMentorSchema, assignmentListSchema, listAssignments, listUnassignedStudents } from "@/modules/mentoring";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  const query = parse(assignmentListSchema, Object.fromEntries(new URL(request.url).searchParams));
  return ok(query.view === "unassigned" ? await listUnassignedStudents(actor, query) : await listAssignments(actor, query));
});

export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await assignMentor(actor, parse(assignMentorSchema, await readJson(request))));
});
