import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { listMentoringStudents, myStudentsSchema } from "@/modules/mentoring";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await listMentoringStudents(actor, parse(myStudentsSchema, Object.fromEntries(new URL(request.url).searchParams))));
});
