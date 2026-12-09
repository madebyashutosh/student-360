import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { assignFaculty, assignmentSchema, listAssignments, listFaculty } from "@/modules/attendance";

export const GET = handle(async () => {
  const actor = await requireActor();
  const [assignments, faculty] = await Promise.all([listAssignments(actor), listFaculty(actor).catch(() => [])]);
  return ok({ assignments, faculty });
});

export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await assignFaculty(actor, parse(assignmentSchema, await readJson(request))), { status: 201 });
});
