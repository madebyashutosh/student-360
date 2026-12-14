import { z } from "zod";
import { requireActor } from "@/lib/auth/session";
import { handle, ok, parse, readJson } from "@/lib/errors/http";
import {
  STRUCTURE_KINDS,
  deleteStructure,
  departmentSchema,
  schoolSchema,
  updateBatch,
  updateBatchSchema,
  updateDepartment,
  updateDivision,
  updateDivisionSchema,
  updateProgram,
  updateProgramSchema,
  updateSchool,
  updateSemester,
  updateSemesterSchema,
} from "@/modules/institution";

const paramsSchema = z.object({ kind: z.enum(STRUCTURE_KINDS), id: z.string().uuid() });

export const PATCH = handle(async (request: Request, ctx: RouteContext<"/api/v1/admin/structure/[kind]/[id]">) => {
  const actor = await requireActor();
  const { kind, id } = parse(paramsSchema, await ctx.params);
  const body = await readJson(request);
  switch (kind) {
    case "schools":
      await updateSchool(actor, id, parse(schoolSchema, body));
      break;
    case "departments":
      await updateDepartment(actor, id, parse(departmentSchema, body));
      break;
    case "programs":
      await updateProgram(actor, id, parse(updateProgramSchema, body));
      break;
    case "batches":
      await updateBatch(actor, id, parse(updateBatchSchema, body));
      break;
    case "divisions":
      await updateDivision(actor, id, parse(updateDivisionSchema, body));
      break;
    case "semesters":
      await updateSemester(actor, id, parse(updateSemesterSchema, body));
      break;
  }
  return ok({ id });
});

export const DELETE = handle(async (_request: Request, ctx: RouteContext<"/api/v1/admin/structure/[kind]/[id]">) => {
  const actor = await requireActor();
  const { kind, id } = parse(paramsSchema, await ctx.params);
  await deleteStructure(actor, kind, id);
  return ok({ id });
});
