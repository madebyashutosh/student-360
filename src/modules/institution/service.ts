import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { authorizeModule } from "@/modules/access";
import { recordAudit, type AuditAction } from "@/modules/audit";
import { assertDepartmentUsable } from "./resolve";
import type {
  ProgramInput,
  UpdateProgramInput,
  DepartmentInput,
  SchoolInput,
  SectionInput,
  SemesterInput,
  StructureListQuery,
  UpdateSectionInput,
} from "./schemas";
import {
  type DepartmentRow,
  type Page,
  type ProgramRow,
  type SchoolRow,
  type SectionRow,
  type SemesterRow,
  type StructureKind,
  type StructureTree,
} from "./shared";

const MODULE = "institution-structure";

const auditActor = (actor: Actor) => ({ id: actor.userId, label: actor.name ?? actor.email });

function mapConflict(err: unknown, message: string): never {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw AppError.conflict(message);
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2003") {
    throw AppError.conflict("This record is still referenced by other records. Deactivate it instead.");
  }
  throw err;
}

function page<T>(items: T[], total: number, q: StructureListQuery): Page<T> {
  return { items, total, page: q.page, pageSize: q.size, pageCount: Math.max(1, Math.ceil(total / q.size)) };
}

const activeFilter = (status?: "active" | "inactive") => (status ? { isActive: status === "active" } : {});
const contains = (q?: string) => (q ? { contains: q, mode: "insensitive" as const } : undefined);

/* -------------------------------- listing -------------------------------- */

export async function listSchools(actor: Actor, q: StructureListQuery): Promise<Page<SchoolRow>> {
  await authorizeModule(actor, MODULE, "VIEW");
  const where: Prisma.SchoolWhereInput = {
    ...activeFilter(q.status),
    ...(q.q ? { OR: [{ name: contains(q.q) }, { code: contains(q.q) }] } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.school.count({ where }),
    prisma.school.findMany({
      where,
      orderBy: { name: "asc" },
      skip: (q.page - 1) * q.size,
      take: q.size,
      include: { _count: { select: { departments: true } } },
    }),
  ]);
  return page(
    rows.map((s) => ({ id: s.id, code: s.code, name: s.name, description: s.description, isActive: s.isActive, departments: s._count.departments })),
    total,
    q,
  );
}

export async function listDepartments(actor: Actor, q: StructureListQuery): Promise<Page<DepartmentRow>> {
  await authorizeModule(actor, MODULE, "VIEW");
  const where: Prisma.DepartmentWhereInput = {
    ...activeFilter(q.status),
    ...(q.schoolId ? { schoolId: q.schoolId } : {}),
    ...(q.q ? { OR: [{ name: contains(q.q) }, { code: contains(q.q) }] } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.department.count({ where }),
    prisma.department.findMany({
      where,
      orderBy: { name: "asc" },
      skip: (q.page - 1) * q.size,
      take: q.size,
      include: { school: { select: { name: true } }, _count: { select: { programs: true, semesters: true, profiles: true } } },
    }),
  ]);
  const sectionCounts = await Promise.all(rows.map((d) => prisma.section.count({ where: { program: { departmentId: d.id } } })));
  return page(
    rows.map((d, i) => ({
      id: d.id,
      code: d.code,
      name: d.name,
      description: d.description,
      isActive: d.isActive,
      schoolId: d.schoolId,
      schoolName: d.school?.name ?? null,
      programs: d._count.programs,
      sections: sectionCounts[i],
      semesters: d._count.semesters,
      students: d._count.profiles,
    })),
    total,
    q,
  );
}

export async function listPrograms(actor: Actor, q: StructureListQuery): Promise<Page<ProgramRow>> {
  await authorizeModule(actor, MODULE, "VIEW");
  const where: Prisma.ProgramWhereInput = {
    ...activeFilter(q.status),
    ...(q.departmentId ? { departmentId: q.departmentId } : {}),
    ...(q.schoolId ? { department: { schoolId: q.schoolId } } : {}),
    ...(q.q ? { OR: [{ name: contains(q.q) }, { code: contains(q.q) }] } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.program.count({ where }),
    prisma.program.findMany({
      where,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      skip: (q.page - 1) * q.size,
      take: q.size,
      include: { department: { select: { name: true, schoolId: true, school: { select: { name: true } } } }, _count: { select: { offerings: true } } },
    }),
  ]);
  const counts = await Promise.all(
    rows.map((p) => Promise.all([prisma.section.count({ where: { programId: p.id } }), prisma.studentProfile.count({ where: { section: { programId: p.id } } })])),
  );
  return page(
    rows.map((p, i) => ({
      id: p.id,
      code: p.code,
      name: p.name,
      description: p.description,
      isActive: p.isActive,
      departmentId: p.departmentId,
      departmentName: p.department.name,
      schoolId: p.department.schoolId,
      schoolName: p.department.school?.name ?? null,
      sections: counts[i][0],
      students: counts[i][1],
      offerings: p._count.offerings,
    })),
    total,
    q,
  );
}

export async function listSections(actor: Actor, q: StructureListQuery): Promise<Page<SectionRow>> {
  await authorizeModule(actor, MODULE, "VIEW");
  const where: Prisma.SectionWhereInput = {
    ...activeFilter(q.status),
    ...(q.programId ? { programId: q.programId } : {}),
    ...(q.departmentId || q.schoolId
      ? { program: { ...(q.departmentId ? { departmentId: q.departmentId } : {}), ...(q.schoolId ? { department: { schoolId: q.schoolId } } : {}) } }
      : {}),
    ...(q.year ? { admissionYear: q.year } : {}),
    ...(q.q ? { name: contains(q.q) } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.section.count({ where }),
    prisma.section.findMany({
      where,
      orderBy: [{ program: { name: "asc" } }, { admissionYear: "desc" }, { name: "asc" }],
      skip: (q.page - 1) * q.size,
      take: q.size,
      include: {
        program: { select: { id: true, code: true, name: true, departmentId: true, department: { select: { name: true, schoolId: true, school: { select: { name: true } } } } } },
        _count: { select: { students: true } },
      },
    }),
  ]);
  return page(
    rows.map((s) => ({
      id: s.id,
      name: s.name,
      isActive: s.isActive,
      status: s.status,
      programId: s.program.id,
      programCode: s.program.code,
      programName: s.program.name,
      departmentId: s.program.departmentId,
      departmentName: s.program.department.name,
      schoolId: s.program.department.schoolId,
      schoolName: s.program.department.school?.name ?? null,
      admissionYear: s.admissionYear,
      expectedGraduationYear: s.expectedGraduationYear,
      students: s._count.students,
    })),
    total,
    q,
  );
}

export async function listSemesters(actor: Actor, q: StructureListQuery): Promise<Page<SemesterRow>> {
  await authorizeModule(actor, MODULE, "VIEW");
  const where: Prisma.SemesterWhereInput = {
    ...activeFilter(q.status),
    ...(q.departmentId ? { departmentId: q.departmentId } : {}),
    ...(q.schoolId ? { department: { schoolId: q.schoolId } } : {}),
    ...(q.q ? { name: contains(q.q) } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.semester.count({ where }),
    prisma.semester.findMany({
      where,
      orderBy: [{ department: { name: "asc" } }, { number: "asc" }],
      skip: (q.page - 1) * q.size,
      take: q.size,
      include: { department: { select: { name: true } } },
    }),
  ]);
  return page(
    rows.map((s) => ({ id: s.id, departmentId: s.departmentId, departmentName: s.department.name, number: s.number, name: s.name, isActive: s.isActive })),
    total,
    q,
  );
}

/**
 * The configured hierarchy, optionally limited to some departments. No authorization: callers
 * (the tree endpoint, student and academic filter options) authorize first.
 */
export async function loadStructure(opts: { includeInactive: boolean; departmentIds?: string[] | null }): Promise<StructureTree> {
  const active = opts.includeInactive ? {} : { isActive: true };
  const [schools, allDepartments, programs, sectionRows, semesters] = await Promise.all([
    prisma.school.findMany({ where: active, orderBy: { name: "asc" }, select: { id: true, code: true, name: true, isActive: true } }),
    prisma.department.findMany({ where: active, orderBy: { name: "asc" }, select: { id: true, code: true, name: true, schoolId: true, isActive: true } }),
    prisma.program.findMany({ where: active, orderBy: { name: "asc" }, select: { id: true, departmentId: true, code: true, name: true, isActive: true } }),
    prisma.section.findMany({
      where: active,
      orderBy: [{ admissionYear: "desc" }, { name: "asc" }],
      select: { id: true, programId: true, name: true, admissionYear: true, expectedGraduationYear: true, status: true, isActive: true },
    }),
    prisma.semester.findMany({ where: active, orderBy: { number: "asc" }, select: { id: true, departmentId: true, number: true, name: true, isActive: true } }),
  ]);
  const scope = opts.departmentIds ? new Set(opts.departmentIds) : null;
  const departments = scope ? allDepartments.filter((d) => scope.has(d.id)) : allDepartments;
  const schoolIds = new Set(departments.map((d) => d.schoolId));
  const scopedPrograms = scope ? programs.filter((p) => scope.has(p.departmentId)) : programs;
  const departmentOfProgram = new Map(scopedPrograms.map((p) => [p.id, p.departmentId]));
  const sections = sectionRows.flatMap((s) => {
    const departmentId = departmentOfProgram.get(s.programId);
    return departmentId ? [{ ...s, departmentId }] : [];
  });
  return {
    schools: scope ? schools.filter((s) => schoolIds.has(s.id)) : schools,
    departments,
    programs: scopedPrograms,
    sections,
    semesters: scope ? semesters.filter((m) => scope.has(m.departmentId)) : semesters,
  };
}

/** Dropdown data for every signed-in user; inactive entries are only exposed to structure administrators. */
export async function getStructureTree(actor: Actor): Promise<StructureTree> {
  const includeInactive = await authorizeModule(actor, MODULE, "VIEW").then(
    () => true,
    () => false,
  );
  return loadStructure({ includeInactive });
}

/* ------------------------------- mutations ------------------------------- */

async function audit(
  tx: Prisma.TransactionClient,
  actor: Actor,
  action: AuditAction,
  kind: StructureKind,
  id: string,
  label: string,
  summary: string,
  changes?: Record<string, unknown>,
) {
  await recordAudit(tx, { actor: auditActor(actor), action, targetType: "STRUCTURE", targetId: id, targetLabel: label, summary, changes: { kind, ...changes } });
}

export async function createSchool(actor: Actor, input: SchoolInput) {
  await authorizeModule(actor, MODULE, "CREATE");
  try {
    return await prisma.$transaction(async (tx) => {
      const row = await tx.school.create({ data: input });
      await audit(tx, actor, "STRUCTURE_CREATED", "schools", row.id, row.code, `Created school ${row.code} ${row.name}`, { code: row.code, name: row.name });
      return row;
    });
  } catch (err) {
    return mapConflict(err, `A school with code ${input.code} already exists`);
  }
}

export async function updateSchool(actor: Actor, id: string, input: SchoolInput) {
  await authorizeModule(actor, MODULE, "EDIT");
  try {
    return await prisma.$transaction(async (tx) => {
      const before = await tx.school.findUnique({ where: { id } });
      if (!before) throw AppError.notFound("School not found");
      const row = await tx.school.update({ where: { id }, data: input });
      await audit(tx, actor, "STRUCTURE_UPDATED", "schools", id, row.code, `Updated school ${row.code}`, {
        before: { code: before.code, name: before.name, description: before.description },
        after: { code: row.code, name: row.name, description: row.description },
      });
      return row;
    });
  } catch (err) {
    return mapConflict(err, `A school with code ${input.code} already exists`);
  }
}

export async function createDepartment(actor: Actor, input: DepartmentInput) {
  await authorizeModule(actor, MODULE, "CREATE");
  try {
    return await prisma.$transaction(async (tx) => {
      const school = await tx.school.findUnique({ where: { id: input.schoolId } });
      if (!school) throw AppError.validation("School not found");
      if (!school.isActive) throw AppError.validation("The school is inactive; activate it before adding departments");
      const row = await tx.department.create({ data: input });
      await audit(tx, actor, "STRUCTURE_CREATED", "departments", row.id, row.code, `Created department ${row.code} ${row.name} under ${school.code}`, {
        code: row.code,
        schoolId: school.id,
      });
      return row;
    });
  } catch (err) {
    return mapConflict(err, `A department with code ${input.code} already exists`);
  }
}

export async function updateDepartment(actor: Actor, id: string, input: DepartmentInput) {
  await authorizeModule(actor, MODULE, "EDIT");
  try {
    return await prisma.$transaction(async (tx) => {
      const before = await tx.department.findUnique({ where: { id } });
      if (!before) throw AppError.notFound("Department not found");
      if (input.schoolId !== before.schoolId) {
        const school = await tx.school.findUnique({ where: { id: input.schoolId } });
        if (!school) throw AppError.validation("School not found");
        if (!school.isActive) throw AppError.validation("The target school is inactive");
      }
      const row = await tx.department.update({ where: { id }, data: input });
      await audit(tx, actor, "STRUCTURE_UPDATED", "departments", id, row.code, `Updated department ${row.code}`, {
        before: { code: before.code, name: before.name, schoolId: before.schoolId },
        after: { code: row.code, name: row.name, schoolId: row.schoolId },
      });
      return row;
    });
  } catch (err) {
    return mapConflict(err, `A department with code ${input.code} already exists`);
  }
}

export async function createProgram(actor: Actor, input: ProgramInput) {
  await authorizeModule(actor, MODULE, "CREATE");
  try {
    return await prisma.$transaction(async (tx) => {
      await assertDepartmentUsable(tx, input.departmentId);
      const row = await tx.program.create({ data: input });
      await audit(tx, actor, "STRUCTURE_CREATED", "programs", row.id, row.code, `Created program ${row.code} ${row.name}`, { departmentId: row.departmentId });
      return row;
    });
  } catch (err) {
    return mapConflict(err, `A program with code ${input.code} already exists in this department`);
  }
}

export async function updateProgram(actor: Actor, id: string, input: UpdateProgramInput) {
  await authorizeModule(actor, MODULE, "EDIT");
  try {
    return await prisma.$transaction(async (tx) => {
      const before = await tx.program.findUnique({ where: { id } });
      if (!before) throw AppError.notFound("Program not found");
      const row = await tx.program.update({ where: { id }, data: input });
      await audit(tx, actor, "STRUCTURE_UPDATED", "programs", id, row.code, `Updated program ${row.code}`, {
        before: { code: before.code, name: before.name, description: before.description },
        after: { code: row.code, name: row.name, description: row.description },
      });
      return row;
    });
  } catch (err) {
    return mapConflict(err, `A program with code ${input.code} already exists in this department`);
  }
}

const duplicateSection = (name: string) => `Section ${name} already exists for this program and admission year`;

export async function createSection(actor: Actor, input: SectionInput) {
  await authorizeModule(actor, MODULE, "CREATE");
  try {
    return await prisma.$transaction(async (tx) => {
      const program = await tx.program.findUnique({ where: { id: input.programId } });
      if (!program) throw AppError.validation("Program not found");
      if (!program.isActive) throw AppError.validation("The program is inactive; activate it before adding sections");
      await assertDepartmentUsable(tx, program.departmentId);
      const clash = await tx.section.findFirst({ where: { programId: program.id, admissionYear: input.admissionYear, name: { equals: input.name, mode: "insensitive" } } });
      if (clash) throw AppError.conflict(duplicateSection(input.name));
      const row = await tx.section.create({
        data: { programId: program.id, name: input.name, admissionYear: input.admissionYear, expectedGraduationYear: input.expectedGraduationYear },
      });
      await audit(tx, actor, "STRUCTURE_CREATED", "sections", row.id, row.name, `Created section ${row.name} of ${program.name} (admission year ${input.admissionYear})`, {
        programId: program.id,
        admissionYear: input.admissionYear,
      });
      return row;
    });
  } catch (err) {
    return mapConflict(err, duplicateSection(input.name));
  }
}

/** Renames a section and/or changes its expected graduation year. Program and admission year are fixed. */
export async function updateSection(actor: Actor, id: string, input: UpdateSectionInput) {
  await authorizeModule(actor, MODULE, "EDIT");
  try {
    return await prisma.$transaction(async (tx) => {
      const before = await tx.section.findUnique({ where: { id }, include: { program: true } });
      if (!before) throw AppError.notFound("Section not found");
      if (input.expectedGraduationYear !== null && input.expectedGraduationYear < before.admissionYear) throw AppError.validation("Graduation year cannot be before the admission year");
      if (input.name.toLowerCase() !== before.name.toLowerCase()) {
        const clash = await tx.section.findFirst({ where: { id: { not: id }, programId: before.programId, admissionYear: before.admissionYear, name: { equals: input.name, mode: "insensitive" } } });
        if (clash) throw AppError.conflict(duplicateSection(input.name));
      }
      const row = await tx.section.update({ where: { id }, data: { name: input.name, expectedGraduationYear: input.expectedGraduationYear } });
      await audit(tx, actor, "STRUCTURE_UPDATED", "sections", id, row.name, `Updated section ${before.name}${row.name !== before.name ? ` (now ${row.name})` : ""} of ${before.program.name}`, {
        before: { name: before.name, expectedGraduationYear: before.expectedGraduationYear },
        after: { name: row.name, expectedGraduationYear: input.expectedGraduationYear },
      });
      return row;
    });
  } catch (err) {
    return mapConflict(err, duplicateSection(input.name));
  }
}

export async function createSemesters(actor: Actor, input: SemesterInput) {
  await authorizeModule(actor, MODULE, "CREATE");
  try {
    return await prisma.$transaction(async (tx) => {
      await assertDepartmentUsable(tx, input.departmentId);
      let numbers: number[];
      if (input.number !== undefined) numbers = [input.number];
      else {
        const top = await tx.semester.aggregate({ where: { departmentId: input.departmentId }, _max: { number: true } });
        const start = (top._max.number ?? 0) + 1;
        numbers = Array.from({ length: input.count ?? 0 }, (_, i) => start + i);
      }
      if (numbers.some((n) => n > 99)) throw AppError.validation("Semester numbers cannot exceed 99");
      const created = [];
      for (const n of numbers) {
        created.push(
          await tx.semester.create({
            data: { departmentId: input.departmentId, number: n, name: input.number !== undefined && input.name ? input.name : `Semester ${n}` },
          }),
        );
      }
      await audit(tx, actor, "STRUCTURE_CREATED", "semesters", created[0].id, `Semester ${numbers.join(", ")}`, `Configured ${created.length} semester(s)`, {
        departmentId: input.departmentId,
        numbers,
      });
      return created;
    });
  } catch (err) {
    return mapConflict(err, "That semester is already configured for this department");
  }
}

export async function updateSemester(actor: Actor, id: string, input: { name: string }) {
  await authorizeModule(actor, MODULE, "EDIT");
  return prisma.$transaction(async (tx) => {
    const before = await tx.semester.findUnique({ where: { id } });
    if (!before) throw AppError.notFound("Semester not found");
    const row = await tx.semester.update({ where: { id }, data: { name: input.name } });
    await audit(tx, actor, "STRUCTURE_UPDATED", "semesters", id, row.name, `Renamed ${before.name} to ${row.name}`, { before: { name: before.name }, after: { name: row.name } });
    return row;
  });
}

/* ----------------------- activation and deletion guards ------------------- */

export async function setStructureActive(actor: Actor, kind: StructureKind, id: string, isActive: boolean) {
  await authorizeModule(actor, MODULE, "EDIT");
  return prisma.$transaction(async (tx) => {
    let label: string;
    switch (kind) {
      case "schools": {
        const row = await tx.school.findUnique({ where: { id } });
        if (!row) throw AppError.notFound("School not found");
        label = row.code;
        if (!isActive && (await tx.department.count({ where: { schoolId: id, isActive: true } })) > 0) {
          throw AppError.conflict("Deactivate this school's active departments first");
        }
        await tx.school.update({ where: { id }, data: { isActive } });
        break;
      }
      case "departments": {
        const row = await tx.department.findUnique({ where: { id }, include: { school: true } });
        if (!row) throw AppError.notFound("Department not found");
        label = row.code;
        if (!isActive && (await tx.program.count({ where: { departmentId: id, isActive: true } })) > 0) {
          throw AppError.conflict("Deactivate this department's active programs first");
        }
        if (isActive && row.school && !row.school.isActive) throw AppError.conflict("Activate the school first");
        await tx.department.update({ where: { id }, data: { isActive } });
        break;
      }
      case "programs": {
        const row = await tx.program.findUnique({ where: { id }, include: { department: true } });
        if (!row) throw AppError.notFound("Program not found");
        label = row.code;
        if (!isActive && (await tx.section.count({ where: { isActive: true, programId: id } })) > 0) {
          throw AppError.conflict("Archive this program's active sections first");
        }
        if (isActive && !row.department.isActive) throw AppError.conflict("Activate the department first");
        await tx.program.update({ where: { id }, data: { isActive } });
        break;
      }
      case "sections": {
        const row = await tx.section.findUnique({ where: { id }, include: { program: { include: { department: true } } } });
        if (!row) throw AppError.notFound("Section not found");
        label = row.name;
        if (isActive && (!row.program.isActive || !row.program.department.isActive)) throw AppError.conflict("Activate the program first");
        await tx.section.update({ where: { id }, data: { isActive } });
        break;
      }
      case "semesters": {
        const row = await tx.semester.findUnique({ where: { id }, include: { department: true } });
        if (!row) throw AppError.notFound("Semester not found");
        label = row.name;
        if (isActive && !row.department.isActive) throw AppError.conflict("Activate the department first");
        await tx.semester.update({ where: { id }, data: { isActive } });
        break;
      }
    }
    await audit(
      tx,
      actor,
      isActive ? "STRUCTURE_ACTIVATED" : "STRUCTURE_DEACTIVATED",
      kind,
      id,
      label,
      `${isActive ? "Activated" : "Archived"} ${kind.slice(0, -1)} ${label}`,
    );
    return { id, isActive };
  });
}

const inUse = () => AppError.conflict("This record has associated data and cannot be deleted. Deactivate it instead.");

/** Hard delete, only for entries nothing refers to (e.g. created by mistake). */
export async function deleteStructure(actor: Actor, kind: StructureKind, id: string) {
  await authorizeModule(actor, MODULE, "MANAGE");
  try {
    await prisma.$transaction(async (tx) => {
      let label: string;
      switch (kind) {
        case "schools": {
          const row = await tx.school.findUnique({ where: { id } });
          if (!row) throw AppError.notFound("School not found");
          label = row.code;
          if ((await tx.department.count({ where: { schoolId: id } })) > 0) throw inUse();
          await tx.school.delete({ where: { id } });
          break;
        }
        case "departments": {
          const row = await tx.department.findUnique({ where: { id } });
          if (!row) throw AppError.notFound("Department not found");
          label = row.code;
          const [sections, subjects, exams, users, programs, offerings] = await Promise.all([
            tx.section.count({ where: { program: { departmentId: id } } }),
            tx.subject.count({ where: { departmentId: id } }),
            tx.examination.count({ where: { departmentId: id } }),
            tx.userProfile.count({ where: { departmentId: id } }),
            tx.program.count({ where: { departmentId: id } }),
            tx.subjectOffering.count({ where: { departmentId: id } }),
          ]);
          if (sections + subjects + exams + users + programs + offerings > 0) throw inUse();
          await tx.semester.deleteMany({ where: { departmentId: id } });
          await tx.department.delete({ where: { id } });
          break;
        }
        case "programs": {
          const row = await tx.program.findUnique({ where: { id } });
          if (!row) throw AppError.notFound("Program not found");
          label = row.code;
          const [sections, offerings, exams, thresholds] = await Promise.all([
            tx.section.count({ where: { programId: id } }),
            tx.subjectOffering.count({ where: { programId: id } }),
            tx.examination.count({ where: { programId: id } }),
            tx.attendanceThreshold.count({ where: { programId: id } }),
          ]);
          if (sections + offerings + exams + thresholds > 0) throw inUse();
          await tx.program.delete({ where: { id } });
          break;
        }
        case "sections": {
          const row = await tx.section.findUnique({ where: { id } });
          if (!row) throw AppError.notFound("Section not found");
          label = row.name;
          const [students, mappings, offerings, sessions, plans, assignments, lectures] = await Promise.all([
            tx.studentProfile.count({ where: { sectionId: id } }),
            tx.studentAcademicMapping.count({ where: { sectionId: id } }),
            tx.subjectOffering.count({ where: { sectionId: id } }),
            tx.attendanceSession.count({ where: { sectionId: id } }),
            tx.subjectLecturePlan.count({ where: { sectionId: id } }),
            tx.facultySubjectAssignment.count({ where: { sectionId: id } }),
            tx.lectureSession.count({ where: { sectionId: id } }),
          ]);
          if (students + mappings + offerings + sessions + plans + assignments + lectures > 0) throw inUse();
          await tx.section.delete({ where: { id } });
          break;
        }
        case "semesters": {
          const row = await tx.semester.findUnique({ where: { id } });
          if (!row) throw AppError.notFound("Semester not found");
          label = row.name;
          const where = { departmentId: row.departmentId, semester: row.number };
          const [subjects, exams, allocations, students] = await Promise.all([
            tx.subject.count({ where }),
            tx.examination.count({ where }),
            tx.subjectAllocation.count({ where: { semester: row.number, subject: { departmentId: row.departmentId } } }),
            tx.studentProfile.count({ where: { semester: row.number, user: { profile: { departmentId: row.departmentId } } } }),
          ]);
          if (subjects + exams + allocations + students > 0) throw inUse();
          await tx.semester.delete({ where: { id } });
          break;
        }
      }
      await audit(tx, actor, "STRUCTURE_DELETED", kind, id, label, `Deleted ${kind.slice(0, -1)} ${label}`);
    });
  } catch (err) {
    return mapConflict(err, "This record is in use");
  }
}

/* ------------------------------ history & usage ----------------------------- */

const STRUCTURE_HISTORY_ACTIONS = ["STRUCTURE_CREATED", "STRUCTURE_UPDATED", "STRUCTURE_ACTIVATED", "STRUCTURE_DEACTIVATED", "STRUCTURE_DELETED"] as const;

/** Audit trail of structure changes, visible to anyone who may view the structure module. */
export async function listStructureHistory(actor: Actor, limit = 100) {
  await authorizeModule(actor, MODULE, "VIEW");
  return prisma.auditLog.findMany({
    where: { targetType: "STRUCTURE", action: { in: [...STRUCTURE_HISTORY_ACTIONS] } },
    select: { id: true, action: true, actorId: true, actorLabel: true, targetType: true, targetId: true, targetLabel: true, summary: true, changes: true, createdAt: true },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit,
  });
}

export interface StructureOverview {
  counts: Record<StructureKind, { active: number; total: number }>;
  students: number;
  activeOfferings: number;
  /** Active entities that cannot yet be used downstream, with where to fix them. */
  gaps: { label: string; count: number; href: string }[];
}

export async function getStructureOverview(actor: Actor): Promise<StructureOverview> {
  await authorizeModule(actor, MODULE, "VIEW");
  const tree = await loadStructure({ includeInactive: true });
  const tally = (rows: { isActive: boolean }[]) => ({ active: rows.filter((x) => x.isActive).length, total: rows.length });
  const counts: StructureOverview["counts"] = {
    schools: tally(tree.schools),
    departments: tally(tree.departments),
    programs: tally(tree.programs),
    sections: tally(tree.sections),
    semesters: tally(tree.semesters),
  };
  const [students, activeOfferings] = await Promise.all([
    prisma.studentProfile.count(),
    prisma.subjectOffering.count({ where: { status: "ACTIVE" } }),
  ]);
  const deptWithoutSchool = tree.departments.filter((d) => d.isActive && !d.schoolId).length;
  const programWithoutSection = tree.programs.filter((p) => p.isActive && !tree.sections.some((s) => s.programId === p.id && s.isActive)).length;
  const gaps = [
    { label: "department(s) are not assigned to a school", count: deptWithoutSchool, href: "/admin/structure?tab=hierarchy&kind=departments" },
    { label: "active program(s) have no section", count: programWithoutSection, href: "/admin/structure?tab=hierarchy&kind=sections" },
  ].filter((g) => g.count > 0);
  return { counts, students, activeOfferings, gaps };
}

export interface AcademicYearRow {
  academicYear: string;
  calendars: number;
  offerings: number;
}

/**
 * Academic years are not an entity: they are the labels already used by semester calendars and subject
 * offerings. This lists them with how much is attached, so administrators see the periods in use.
 */
export async function listAcademicYears(actor: Actor): Promise<AcademicYearRow[]> {
  await authorizeModule(actor, MODULE, "VIEW");
  const [calendars, offerings] = await Promise.all([
    prisma.semesterCalendar.groupBy({ by: ["academicYear"], _count: { _all: true } }),
    prisma.subjectOffering.groupBy({ by: ["academicYear"], where: { academicYear: { not: null } }, _count: { _all: true } }),
  ]);
  const byYear = new Map<string, AcademicYearRow>();
  const row = (y: string) => byYear.get(y) ?? { academicYear: y, calendars: 0, offerings: 0 };
  for (const c of calendars) byYear.set(c.academicYear, { ...row(c.academicYear), calendars: c._count._all });
  for (const o of offerings) if (o.academicYear) byYear.set(o.academicYear, { ...row(o.academicYear), offerings: o._count._all });
  return [...byYear.values()].sort((a, b) => b.academicYear.localeCompare(a.academicYear));
}
