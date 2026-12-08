import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { changeAcademicStatus, changeAcademicStatusSchema } from "@/modules/students";

export const PATCH = handle(async (request: Request, ctx: RouteContext<"/api/v1/students/[id]/status">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  const { academicStatus } = parse(changeAcademicStatusSchema, await readJson(request));
  await changeAcademicStatus(actor, id, academicStatus);
  return ok({ id, academicStatus });
});
