import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { recordAudit } from "@/modules/audit/record";
import type { AssignMentorInput, AssignmentListQuery, EndAssignmentInput } from "./schemas";
import {
  and,
  auditActor,
  authorizeMentoringList,
  clampPage,
  pageOf,
  personMap,
  personOf,
  studentRefSelect,
  studentSearch,
  studentWhere,
  toStudentRef,
} from "./scope";
import type { AssignmentView, Paged, StudentRef } from "./shared";

const assignmentInclude = { student: { select: studentRefSelect } } satisfies Prisma.MentorAssignmentInclude;

/** Staff who can be chosen as a mentor: active accounts holding the Mentor role. */
async function loadMentor(mentorId: string) {
  const user = await prisma.user.findFirst({
    where: { id: mentorId, roles: { some: { role: "MENTOR" } }, profile: { status: "ACTIVE" } },
    select: { id: true, name: true },
  });
  if (!user) throw AppError.validation("Choose an active user who holds the Mentor role");
  return user;
}

export interface AssignResult {
  assigned: number;
  reassigned: number;
  /** Students who already had this mentor; nothing was changed for them. */
  unchanged: number;
}

/**
 * Assigns one mentor to many students. A student has at most one active mentor: moving a student who already
 * has a different mentor must be requested explicitly (`reassign`) with a reason, ends the previous assignment
 * (kept in history) and starts the new one in the same transaction.
 */
export async function assignMentor(actor: Actor, input: AssignMentorInput): Promise<AssignResult> {
  await authorizeMentoringList(actor, "mentoring:assign", "MANAGE");
  const mentor = await loadMentor(input.mentorId);
  const studentIds = [...new Set(input.studentIds)];

  const students = await prisma.studentProfile.findMany({
    where: { userId: { in: studentIds } },
    select: { userId: true, user: { select: { name: true } } },
  });
  if (students.length !== studentIds.length) throw AppError.validation("One or more students were not found");

  const current = await prisma.mentorAssignment.findMany({ where: { studentId: { in: studentIds }, endedAt: null } });
  const byStudent = new Map(current.map((a) => [a.studentId, a]));
  const toMove = studentIds.filter((id) => byStudent.has(id) && byStudent.get(id)?.mentorId !== mentor.id);
  if (toMove.length && !input.reassign) {
    throw AppError.conflict(`${toMove.length} selected student(s) already have a different active mentor. Confirm the reassignment and give a reason to move them.`);
  }
  if (toMove.length && !input.reason) throw AppError.validation("A reason is required to reassign a mentor");

  const names = new Map(students.map((s) => [s.userId, s.user.name]));
  const result: AssignResult = { assigned: 0, reassigned: 0, unchanged: 0 };
  try {
    await prisma.$transaction(async (tx) => {
      for (const studentId of studentIds) {
        const existing = byStudent.get(studentId);
        if (existing?.mentorId === mentor.id) {
          result.unchanged += 1;
          continue;
        }
        if (existing) {
          // The guarded update fails if a concurrent request already ended this assignment.
          const ended = await tx.mentorAssignment.updateMany({
            where: { id: existing.id, endedAt: null },
            data: { endedAt: new Date(), endedById: actor.userId, endReason: input.reason ?? "Reassigned", activeStudentId: null },
          });
          if (ended.count !== 1) throw AppError.conflict("This student's mentor was changed by someone else. Reload and try again.");
        }
        await tx.mentorAssignment.create({
          data: { studentId, mentorId: mentor.id, assignedById: actor.userId, reason: input.reason, activeStudentId: studentId },
        });
        await recordAudit(tx, {
          actor: auditActor(actor),
          action: existing ? "MENTOR_REASSIGNED" : "MENTOR_ASSIGNED",
          targetType: "MENTORING",
          targetId: studentId,
          targetLabel: names.get(studentId),
          summary: existing ? `Mentor changed to ${mentor.name}` : `Mentor ${mentor.name} assigned`,
          changes: { mentorId: mentor.id, previousMentorId: existing?.mentorId ?? null, reason: input.reason ?? null },
        });
        if (existing) result.reassigned += 1;
        else result.assigned += 1;
      }
    });
  } catch (err) {
    // The unique active-assignment key rejects a concurrent double assignment.
    if (typeof err === "object" && err && "code" in err && err.code === "P2002") {
      throw AppError.conflict("A student already has an active mentor. Reload and try again.");
    }
    throw err;
  }
  return result;
}

/** Ends the active mentor assignment of the given students without naming a replacement. */
export async function endAssignments(actor: Actor, input: EndAssignmentInput): Promise<{ ended: number }> {
  await authorizeMentoringList(actor, "mentoring:assign", "MANAGE");
  const studentIds = [...new Set(input.studentIds)];
  const current = await prisma.mentorAssignment.findMany({
    where: { studentId: { in: studentIds }, endedAt: null },
    include: { student: { select: { user: { select: { name: true } } } } },
  });
  if (!current.length) throw AppError.validation("None of the selected students has an active mentor");
  await prisma.$transaction(async (tx) => {
    for (const a of current) {
      await tx.mentorAssignment.update({
        where: { id: a.id },
        data: { endedAt: new Date(), endedById: actor.userId, endReason: input.reason, activeStudentId: null },
      });
      await recordAudit(tx, {
        actor: auditActor(actor),
        action: "MENTOR_UNASSIGNED",
        targetType: "MENTORING",
        targetId: a.studentId,
        targetLabel: a.student.user.name,
        summary: "Mentor assignment ended",
        changes: { mentorId: a.mentorId, reason: input.reason },
      });
    }
  });
  return { ended: current.length };
}

export async function toAssignmentViews(rows: Prisma.MentorAssignmentGetPayload<{ include: typeof assignmentInclude }>[]): Promise<AssignmentView[]> {
  const people = await personMap(rows.flatMap((r) => [r.mentorId, r.assignedById, r.endedById]));
  return rows.map((r) => ({
    id: r.id,
    student: toStudentRef(r.student),
    mentor: personOf(people, r.mentorId) ?? { id: r.mentorId, name: "Removed user" },
    assignedAt: r.assignedAt,
    assignedBy: personOf(people, r.assignedById),
    reason: r.reason,
    endedAt: r.endedAt,
    endedBy: personOf(people, r.endedById),
    endReason: r.endReason,
    active: r.endedAt === null,
  }));
}

/** Full assignment history of one student, newest first. Callers authorize the student first. */
export async function getAssignmentHistory(studentId: string): Promise<AssignmentView[]> {
  const rows = await prisma.mentorAssignment.findMany({ where: { studentId }, include: assignmentInclude, orderBy: [{ assignedAt: "desc" }, { id: "desc" }] });
  return toAssignmentViews(rows);
}

export async function listAssignments(actor: Actor, query: AssignmentListQuery): Promise<Paged<AssignmentView>> {
  const scoped = await authorizeMentoringList(actor);
  const where: Prisma.MentorAssignmentWhereInput = {
    ...(query.view === "history" ? {} : { endedAt: null }),
    ...(query.mentorId ? { mentorId: query.mentorId } : {}),
    student: and(
      studentWhere(scoped),
      studentSearch(query.q),
      query.departmentId ? { user: { profile: { departmentId: query.departmentId } } } : undefined,
      query.admissionYear ? { admissionYear: query.admissionYear } : undefined,
    ),
  };
  const total = await prisma.mentorAssignment.count({ where });
  const page = clampPage(total, query.page, query.pageSize);
  const rows = total
    ? await prisma.mentorAssignment.findMany({
        where,
        include: assignmentInclude,
        orderBy: [{ assignedAt: "desc" }, { id: "asc" }],
        skip: (page - 1) * query.pageSize,
        take: query.pageSize,
      })
    : [];
  return pageOf(await toAssignmentViews(rows), total, page, query.pageSize);
}

/** Students in the actor's scope without an active mentor. */
export async function listUnassignedStudents(actor: Actor, query: AssignmentListQuery): Promise<Paged<StudentRef>> {
  const scoped = await authorizeMentoringList(actor);
  const where: Prisma.StudentProfileWhereInput = and(
    studentWhere(scoped),
    studentSearch(query.q),
    { academicStatus: "ACTIVE", mentorAssignments: { none: { endedAt: null } } },
    query.departmentId ? { user: { profile: { departmentId: query.departmentId } } } : undefined,
    query.admissionYear ? { admissionYear: query.admissionYear } : undefined,
  );
  const total = await prisma.studentProfile.count({ where });
  const page = clampPage(total, query.page, query.pageSize);
  const rows = total
    ? await prisma.studentProfile.findMany({
        where,
        select: studentRefSelect,
        orderBy: [{ user: { name: "asc" } }, { userId: "asc" }],
        skip: (page - 1) * query.pageSize,
        take: query.pageSize,
      })
    : [];
  return pageOf(rows.map(toStudentRef), total, page, query.pageSize);
}
