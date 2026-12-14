import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { assertDepartmentUsable, assertSemesterConfigured, type Page } from "@/modules/institution";
import { recordAudit } from "@/modules/audit/record";
import type { OfferingInput, OfferingListQuery } from "./schemas";
import { auditActor, authorizeCatalogueWrite, authorizeSubjectRead } from "./scope";
import { offeringScopeKey, type OfferingRow } from "./shared";

const select = {
  id: true,
  subjectId: true,
  departmentId: true,
  programId: true,
  admissionYear: true,
  sectionId: true,
  semester: true,
  academicYear: true,
  status: true,
  subject: { select: { code: true, name: true } },
  department: { select: { name: true, school: { select: { name: true } } } },
  program: { select: { name: true } },
  section: { select: { name: true } },
} satisfies Prisma.SubjectOfferingSelect;

function toRow(o: Prisma.SubjectOfferingGetPayload<{ select: typeof select }>): OfferingRow {
  return {
    id: o.id,
    subjectId: o.subjectId,
    subjectCode: o.subject.code,
    subjectName: o.subject.name,
    departmentId: o.departmentId,
    departmentName: o.department.name,
    schoolName: o.department.school?.name ?? null,
    programId: o.programId,
    programName: o.program?.name ?? null,
    admissionYear: o.admissionYear,
    sectionId: o.sectionId,
    sectionName: o.section?.name ?? null,
    semester: o.semester,
    academicYear: o.academicYear,
    status: o.status,
  };
}

export async function listOfferings(actor: Actor, q: OfferingListQuery): Promise<Page<OfferingRow>> {
  await authorizeSubjectRead(actor);
  const where: Prisma.SubjectOfferingWhereInput = {
    ...(q.status === "all" ? {} : { status: q.status === "active" ? "ACTIVE" : "ARCHIVED" }),
    ...(q.subjectId ? { subjectId: q.subjectId } : {}),
    ...(q.departmentId ? { departmentId: q.departmentId } : {}),
    ...(q.programId ? { programId: q.programId } : {}),
    ...(q.admissionYear ? { admissionYear: q.admissionYear } : {}),
    ...(q.sectionId ? { sectionId: q.sectionId } : {}),
    ...(q.semester ? { semester: q.semester } : {}),
    ...(q.academicYear ? { academicYear: q.academicYear } : {}),
    ...(q.q ? { subject: { OR: [{ code: { contains: q.q, mode: "insensitive" } }, { name: { contains: q.q, mode: "insensitive" } }] } } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.subjectOffering.count({ where }),
    prisma.subjectOffering.findMany({
      where,
      select,
      orderBy: [{ subject: { code: "asc" } }, { semester: "asc" }, { id: "asc" }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
  ]);
  return { items: rows.map(toRow), total, page: q.page, pageSize: q.pageSize, pageCount: Math.max(1, Math.ceil(total / q.pageSize)) };
}

/** The context must be coherent: the program inside the department, the section inside the program and admission year. */
async function validateContext(db: Prisma.TransactionClient, input: OfferingInput): Promise<void> {
  await assertDepartmentUsable(db, input.departmentId);
  await assertSemesterConfigured(db, input.departmentId, input.semester);
  if (input.programId) {
    const program = await db.program.findUnique({ where: { id: input.programId }, select: { departmentId: true, isActive: true } });
    if (!program || program.departmentId !== input.departmentId) throw AppError.validation("The program does not belong to this department");
    if (!program.isActive) throw AppError.validation("The program is inactive");
  }
  if (input.admissionYear && !input.programId) throw AppError.validation("Select a program to narrow the offering to an admission year");
  if (input.sectionId) {
    if (!input.programId || !input.admissionYear) throw AppError.validation("Select a program and admission year to narrow the offering to a section");
    const section = await db.section.findUnique({ where: { id: input.sectionId }, select: { programId: true, admissionYear: true, isActive: true } });
    if (!section || section.programId !== input.programId || section.admissionYear !== input.admissionYear) throw AppError.validation("The section does not belong to this program and admission year");
    if (!section.isActive) throw AppError.validation("The section is inactive");
  }
}

/** Adds an offering, or re-activates an archived one with the same context. */
export async function saveOffering(actor: Actor, subjectId: string, input: OfferingInput): Promise<OfferingRow> {
  const subject = await prisma.subject.findUnique({ where: { id: subjectId }, select: { code: true, isActive: true, departmentId: true } });
  if (!subject) throw AppError.notFound("Subject not found");
  await authorizeCatalogueWrite(actor, "CREATE", input.departmentId);
  if (!subject.isActive) throw AppError.conflict("Restore the subject before adding offerings");
  const scopeKey = offeringScopeKey(input);
  const id = await prisma.$transaction(async (tx) => {
    await validateContext(tx, input);
    const existing = await tx.subjectOffering.findUnique({ where: { subjectId_scopeKey: { subjectId, scopeKey } } });
    if (existing?.status === "ACTIVE") throw AppError.conflict("This subject is already offered in this context");
    const data = {
      departmentId: input.departmentId,
      programId: input.programId ?? null,
      admissionYear: input.admissionYear ?? null,
      sectionId: input.sectionId ?? null,
      semester: input.semester,
      academicYear: input.academicYear ?? null,
      updatedById: actor.userId,
    };
    const offering = existing
      ? await tx.subjectOffering.update({ where: { id: existing.id }, data: { ...data, status: "ACTIVE", archivedAt: null } })
      : await tx.subjectOffering.create({ data: { ...data, subjectId, scopeKey, createdById: actor.userId } });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "SUBJECT_OFFERING_SAVED",
      targetType: "SUBJECT",
      targetId: subjectId,
      targetLabel: subject.code,
      summary: `${existing ? "Re-activated" : "Added"} offering of ${subject.code}: semester ${input.semester}${input.academicYear ? `, ${input.academicYear}` : ""}`,
      changes: { offeringId: offering.id, scopeKey },
    });
    return offering.id;
  });
  return toRow(await prisma.subjectOffering.findUniqueOrThrow({ where: { id }, select }));
}

async function loadOffering(id: string) {
  const o = await prisma.subjectOffering.findUnique({ where: { id }, select: { id: true, status: true, departmentId: true, subjectId: true, semester: true, scopeKey: true, subject: { select: { code: true, isActive: true } } } });
  if (!o) throw AppError.notFound("Offering not found");
  return o;
}

export async function archiveOffering(actor: Actor, id: string): Promise<void> {
  const o = await loadOffering(id);
  await authorizeCatalogueWrite(actor, "EDIT", o.departmentId);
  if (o.status === "ARCHIVED") return;
  await prisma.$transaction(async (tx) => {
    await tx.subjectOffering.update({ where: { id }, data: { status: "ARCHIVED", archivedAt: new Date(), updatedById: actor.userId } });
    await recordAudit(tx, { actor: auditActor(actor), action: "SUBJECT_OFFERING_ARCHIVED", targetType: "SUBJECT", targetId: o.subjectId, targetLabel: o.subject.code, summary: `Archived offering of ${o.subject.code} (semester ${o.semester})`, changes: { offeringId: id, scopeKey: o.scopeKey } });
  });
}

/** Offerings carry no history of their own, so removal is only for archived ones; archive keeps the record. */
export async function removeOffering(actor: Actor, id: string): Promise<void> {
  const o = await loadOffering(id);
  await authorizeCatalogueWrite(actor, "DELETE", o.departmentId);
  if (o.status !== "ARCHIVED") throw AppError.conflict("Archive the offering before removing it");
  await prisma.$transaction(async (tx) => {
    await tx.subjectOffering.delete({ where: { id } });
    await recordAudit(tx, { actor: auditActor(actor), action: "SUBJECT_OFFERING_REMOVED", targetType: "SUBJECT", targetId: o.subjectId, targetLabel: o.subject.code, summary: `Removed archived offering of ${o.subject.code} (semester ${o.semester})`, changes: { offeringId: id, scopeKey: o.scopeKey } });
  });
}

export type OfferingContext = { subjectId: string; departmentId: string; semester?: number; programId?: string; admissionYear?: number; sectionId?: string; academicYear?: string };

/**
 * Active offerings that apply to an academic context. An offering applies when its department and semester match
 * and its program, admission year, section and academic year are either unrestricted (null) or equal to the context.
 */
export async function findApplicableOfferings(db: Prisma.TransactionClient | typeof prisma, ctx: OfferingContext) {
  return db.subjectOffering.findMany({
    where: {
      subjectId: ctx.subjectId,
      departmentId: ctx.departmentId,
      status: "ACTIVE",
      ...(ctx.semester !== undefined ? { semester: ctx.semester } : {}),
      AND: [
        { OR: [{ programId: null }, ...(ctx.programId ? [{ programId: ctx.programId }] : [])] },
        { OR: [{ admissionYear: null }, ...(ctx.admissionYear ? [{ admissionYear: ctx.admissionYear }] : [])] },
        { OR: [{ sectionId: null }, ...(ctx.sectionId ? [{ sectionId: ctx.sectionId }] : [])] },
        { OR: [{ academicYear: null }, ...(ctx.academicYear ? [{ academicYear: ctx.academicYear }] : [])] },
      ],
    },
    select: { id: true, semester: true },
  });
}

/** True when the subject has an active offering for the context; the offering, not the subject's home values, is the academic source of truth. */
export async function hasApplicableOffering(db: Prisma.TransactionClient | typeof prisma, ctx: OfferingContext): Promise<boolean> {
  return (await findApplicableOfferings(db, ctx)).length > 0;
}
