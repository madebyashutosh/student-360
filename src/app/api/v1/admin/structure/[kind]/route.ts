import { z } from "zod";
import { requireActor } from "@/lib/auth/session";
import { handle, ok, parse, readJson } from "@/lib/errors/http";
import {
  STRUCTURE_KINDS,
  batchSchema,
  createBatch,
  createDepartment,
  createDivision,
  createProgram,
  createSchool,
  createSemesters,
  departmentSchema,
  divisionSchema,
  listBatches,
  listDepartments,
  listDivisions,
  listQuerySchema,
  listPrograms,
  listSchools,
  listSemesters,
  programSchema,
  schoolSchema,
  semesterSchema,
} from "@/modules/institution";

export const GET = handle(async (request: Request, ctx: RouteContext<"/api/v1/admin/structure/[kind]">) => {
  const actor = await requireActor();
  const { kind } = parse(z.object({ kind: z.enum(STRUCTURE_KINDS) }), await ctx.params);
  const query = parse(listQuerySchema, Object.fromEntries(new URL(request.url).searchParams));
  switch (kind) {
    case "schools":
      return ok(await listSchools(actor, query));
    case "departments":
      return ok(await listDepartments(actor, query));
    case "programs":
      return ok(await listPrograms(actor, query));
    case "batches":
      return ok(await listBatches(actor, query));
    case "divisions":
      return ok(await listDivisions(actor, query));
    case "semesters":
      return ok(await listSemesters(actor, query));
  }
});

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/admin/structure/[kind]">) => {
  const actor = await requireActor();
  const { kind } = parse(z.object({ kind: z.enum(STRUCTURE_KINDS) }), await ctx.params);
  const body = await readJson(request);
  switch (kind) {
    case "schools":
      return ok(await createSchool(actor, parse(schoolSchema, body)), { status: 201 });
    case "departments":
      return ok(await createDepartment(actor, parse(departmentSchema, body)), { status: 201 });
    case "programs":
      return ok(await createProgram(actor, parse(programSchema, body)), { status: 201 });
    case "batches":
      return ok(await createBatch(actor, parse(batchSchema, body)), { status: 201 });
    case "divisions":
      return ok(await createDivision(actor, parse(divisionSchema, body)), { status: 201 });
    case "semesters":
      return ok(await createSemesters(actor, parse(semesterSchema, body)), { status: 201 });
  }
});
