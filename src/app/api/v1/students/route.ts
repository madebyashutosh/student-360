import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { createStudent, createStudentSchema, listStudents, studentListQuerySchema } from "@/modules/students";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  const params = Object.fromEntries(new URL(request.url).searchParams);
  return ok(await listStudents(actor, parse(studentListQuerySchema, params)));
});

export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  const input = parse(createStudentSchema, await readJson(request));
  return ok(await createStudent(actor, input), { status: 201 });
});
