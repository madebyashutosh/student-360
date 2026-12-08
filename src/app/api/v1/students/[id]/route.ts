import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getStudentProfile, updateStudent, updateStudentSchema } from "@/modules/students";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/students/[id]">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  return ok(await getStudentProfile(actor, id));
});

export const PATCH = handle(async (request: Request, ctx: RouteContext<"/api/v1/students/[id]">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  await updateStudent(actor, id, parse(updateStudentSchema, await readJson(request)));
  return ok({ id });
});
