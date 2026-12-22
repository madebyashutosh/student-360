import { randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import type { AccountStatus, RecordSource } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db/prisma";
import { unusablePasswordHash } from "@/lib/auth/tokens";
import { AppError } from "@/lib/errors/app-error";
import { can } from "@/lib/permissions";
import type { Actor } from "@/lib/permissions/types";
import {
  authorizeModule,
  authorizeStudentRead,
  authorizeStudentWrite,
  canAccessModule,
  canViewStudentContacts,
  studentReadFilter,
  withStudentIdentity,
} from "@/modules/access";
import { syncStudentMapping } from "@/modules/academics";
import { getStructureTree, resolveAssignment } from "@/modules/institution";
import { listAuditForTarget, recordAudit } from "@/modules/audit";
import { sendInvitationEmail } from "@/modules/users";
import type { CreateStudentInput, StudentListQuery, UpdateStudentInput } from "./schemas";
import type {
  AcademicStatus,
  ContactView,
  ProfileCompletion,
  StudentFilterOptions,
  StudentListResult,
  StudentRow,
  StudentSummary,
  TimelineEvent,
} from "./shared";
import { ACADEMIC_STATUS_LABELS, scoreProfileCompletion } from "./shared";

const MODULE = "students";
const auditActor = (actor: Actor) => ({ id: actor.userId, label: actor.email });

const studentBase: Prisma.UserWhereInput = {
  studentProfile: { isNot: null },
  roles: { some: { role: "STUDENT" } },
};

/** Every student query starts here: only student records, only those the actor's scope reaches. */
function scopedWhere(actor: Actor, extra: Prisma.UserWhereInput[] = []): Prisma.UserWhereInput {
  const scope = studentReadFilter(actor);
  return { AND: [studentBase, ...(scope ? [scope] : []), ...extra] };
}

const listInclude = {
  profile: { select: { institutionalId: true, status: true, department: { select: { id: true, name: true, code: true, school: { select: { id: true, name: true } } } } } },
  studentProfile: { include: { section: { select: { name: true, program: { select: { id: true, name: true, code: true } } } } } },
} satisfies Prisma.UserInclude;

type ListedUser = Prisma.UserGetPayload<{ include: typeof listInclude }>;

function toStudentRow(u: ListedUser): StudentRow {
  const sp = u.studentProfile;
  if (!sp) throw new Error("Student record without a StudentProfile");
  const dept = u.profile?.department ?? null;
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    image: u.image,
    institutionalId: u.profile?.institutionalId ?? null,
    admissionNumber: sp.admissionNumber,
    admissionYear: sp.admissionYear,
    department: dept ? { id: dept.id, name: dept.name, code: dept.code } : null,
    school: dept?.school ?? null,
    program: sp.section?.program ?? null,
    sectionId: sp.sectionId,
    section: sp.section?.name ?? null,
    semester: sp.semester,
    academicStatus: sp.academicStatus,
    accountStatus: u.profile?.status ?? "PENDING_ACTIVATION",
    createdAt: u.createdAt,
  };
}

/**
 * The one definition of an incomplete student profile: a missing contact detail, date of birth, section, semester,
 * department, or a guardian / emergency contact. Used by the summary count and the list filter so they always agree.
 */
export const INCOMPLETE_PROFILE_WHERE: Prisma.UserWhereInput = {
  OR: [
    { profile: { is: null } },
    { profile: { phone: null } },
    { profile: { departmentId: null } },
    { studentProfile: { dateOfBirth: null } },
    { studentProfile: { sectionId: null } },
    { studentProfile: { semester: null } },
    { studentProfile: { contacts: { none: { contactType: "GUARDIAN" } } } },
    { studentProfile: { contacts: { none: { contactType: "EMERGENCY" } } } },
  ],
};

function filterClauses(query: StudentListQuery): Prisma.UserWhereInput[] {
  const clauses: Prisma.UserWhereInput[] = [];
  if (query.q) {
    const contains = { contains: query.q, mode: "insensitive" as const };
    clauses.push({
      OR: [
        { name: contains },
        { email: contains },
        { profile: { institutionalId: contains } },
        { studentProfile: { admissionNumber: contains } },
        { studentProfile: { section: { name: contains } } },
        { studentProfile: { section: { program: { OR: [{ name: contains }, { code: contains }] } } } },
        { profile: { department: { OR: [{ name: contains }, { code: contains }] } } },
        { profile: { department: { school: { name: contains } } } },
      ],
    });
  }
  if (query.school) clauses.push({ profile: { department: { schoolId: query.school } } });
  if (query.dept) clauses.push({ profile: { departmentId: query.dept } });
  if (query.program) clauses.push({ studentProfile: { section: { programId: query.program } } });
  // Sections are matched by id: the same label in another program or admission year is a different section.
  if (query.section) clauses.push({ studentProfile: { sectionId: query.section } });
  if (query.semester) clauses.push({ studentProfile: { semester: query.semester } });
  if (query.year) clauses.push({ studentProfile: { admissionYear: query.year } });
  if (query.academic.length) {
    clauses.push({ studentProfile: { academicStatus: { in: query.academic as AcademicStatus[] } } });
  }
  if (query.account.length) {
    clauses.push({ profile: { status: { in: query.account as AccountStatus[] } } });
  }
  if (query.incomplete) clauses.push(INCOMPLETE_PROFILE_WHERE);
  return clauses;
}

function orderBy(query: StudentListQuery): Prisma.UserOrderByWithRelationInput[] {
  const dir = query.dir;
  const primary: Prisma.UserOrderByWithRelationInput =
    query.sort === "name"
      ? { name: dir }
      : query.sort === "institutionalId"
        ? { profile: { institutionalId: dir } }
        : query.sort === "admissionNumber"
          ? { studentProfile: { admissionNumber: dir } }
          : query.sort === "admissionYear"
            ? { studentProfile: { admissionYear: dir } }
            : query.sort === "semester"
              ? { studentProfile: { semester: dir } }
              : { createdAt: dir };
  return [primary, { id: "asc" }];
}

/** Server-side search, filter, sort and pagination. Never loads more than one page. */
export async function listStudents(actor: Actor, query: StudentListQuery): Promise<StudentListResult> {
  await authorizeModule(actor, MODULE, "VIEW");
  const where = scopedWhere(actor, filterClauses(query));
  const total = await prisma.user.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / query.size));
  const page = Math.min(query.page, pageCount);
  const users = total
    ? await prisma.user.findMany({
        where,
        include: listInclude,
        orderBy: orderBy(query),
        skip: (page - 1) * query.size,
        take: query.size,
      })
    : [];
  return { items: users.map(toStudentRow), total, page, pageSize: query.size, pageCount };
}

/** Total students visible to the actor (tab label), ignoring filters. */
export async function countStudents(actor: Actor): Promise<number> {
  await authorizeModule(actor, MODULE, "VIEW");
  return prisma.user.count({ where: scopedWhere(actor) });
}

export async function getStudentSummary(actor: Actor): Promise<StudentSummary> {
  await authorizeModule(actor, MODULE, "VIEW");
  const count = (...extra: Prisma.UserWhereInput[]) => prisma.user.count({ where: scopedWhere(actor, extra) });
  const academic = (statuses: AcademicStatus[]): Prisma.UserWhereInput => ({
    studentProfile: { academicStatus: { in: statuses } },
  });
  const [total, active, graduated, inactive, incompleteCount] = await Promise.all([
    count(),
    count(academic(["ACTIVE"])),
    count(academic(["GRADUATED"])),
    count(academic(["ON_LEAVE", "DISCONTINUED"])),
    count(INCOMPLETE_PROFILE_WHERE),
  ]);
  return { total, active, graduated, inactive, incomplete: incompleteCount };
}

export async function getStudentFilterOptions(actor: Actor): Promise<StudentFilterOptions> {
  await authorizeModule(actor, MODULE, "VIEW");
  const [structure, years] = await Promise.all([
    getStructureTree(actor),
    prisma.studentProfile.findMany({
      where: { user: scopedWhere(actor) },
      select: { admissionYear: true },
      distinct: ["admissionYear"],
      take: 200,
    }),
  ]);
  const uniq = <T>(values: T[]) => [...new Set(values)];
  return {
    schools: structure.schools.map(({ id, name }) => ({ id, name })),
    departments: structure.departments.map(({ id, name, code, schoolId }) => ({ id, name, code, schoolId })),
    semesters: uniq(structure.semesters.map((s) => s.number)).sort((a, b) => a - b),
    admissionYears: uniq(years.map((p) => p.admissionYear)).sort((a, b) => b - a),
    structure,
  };
}

// ---------- writes ----------

async function assertDepartment(departmentId: string | null) {
  if (departmentId && !(await prisma.department.count({ where: { id: departmentId } }))) {
    throw AppError.validation("Department not found");
  }
}

async function assertNoDuplicates(input: { email?: string; institutionalId: string; admissionNumber: string }, exceptId?: string) {
  const notSelf = exceptId ? { not: exceptId } : undefined;
  if (input.email) {
    if (await prisma.user.findFirst({ where: { email: input.email }, select: { id: true } })) {
      throw AppError.conflict("A user with this login email already exists");
    }
  }
  if (await prisma.userProfile.findFirst({ where: { institutionalId: input.institutionalId, userId: notSelf }, select: { userId: true } })) {
    throw AppError.conflict("This institutional student ID is already assigned");
  }
  if (await prisma.studentProfile.findFirst({ where: { admissionNumber: input.admissionNumber, userId: notSelf }, select: { userId: true } })) {
    throw AppError.conflict("This admission number is already assigned");
  }
}

const toDate = (v: string | null) => (v ? new Date(`${v}T00:00:00.000Z`) : null);

function contactRows(input: Pick<UpdateStudentInput, "guardian" | "emergency">) {
  return (["GUARDIAN", "EMERGENCY"] as const).flatMap((type) => {
    const c = type === "GUARDIAN" ? input.guardian : input.emergency;
    return c?.name && c.relationship && c.phone
      ? [{ contactType: type, name: c.name, relationship: c.relationship, phone: c.phone, email: c.email }]
      : [];
  });
}

/** `source` is set by the calling service (never by request input), so a client cannot claim a different origin. */
export async function createStudent(actor: Actor, input: CreateStudentInput, source: RecordSource = "OFFICIAL_STAFF"): Promise<{ id: string }> {
  await authorizeModule(actor, MODULE, "CREATE");
  if (!can(withStudentIdentity(actor), "student:write", { departmentId: input.departmentId ?? undefined })) {
    throw AppError.forbidden();
  }
  await assertDepartment(input.departmentId);
  await assertNoDuplicates(input);

  const id = randomUUID();
  const passwordHash = await unusablePasswordHash();
  try {
    // One transaction: a failure at any step leaves neither a user nor a student profile behind.
    await prisma.$transaction(
      async (tx) => {
        const place = await resolveAssignment(tx, {
          departmentId: input.departmentId,
          sectionId: input.sectionId,
          admissionYear: input.admissionYear,
          semester: input.semester,
        });
        if (input.programId && input.sectionId && place.programId !== input.programId) throw AppError.validation("The section does not belong to the selected program");
        await tx.user.create({
          data: {
            id,
            name: input.name,
            email: input.email,
            accounts: { create: { id: randomUUID(), accountId: id, providerId: "credential", password: passwordHash } },
            roles: { create: [{ role: "STUDENT" }] },
            profile: {
              create: {
                status: input.accountStatus,
                institutionalId: input.institutionalId,
                departmentId: input.departmentId,
                phone: input.phone,
                invitedAt: input.accountStatus === "INVITED" ? new Date() : null,
              },
            },
            studentProfile: {
              create: {
                admissionNumber: input.admissionNumber,
                admissionYear: input.admissionYear,
                admissionDate: toDate(input.admissionDate),
                dateOfBirth: toDate(input.dateOfBirth),
                gender: input.gender,
                personalEmail: input.personalEmail,
                sectionId: place.sectionId,
                semester: place.semester,
                academicStatus: input.academicStatus,
                source,
                createdById: actor.userId,
                contacts: { create: contactRows(input) },
              },
            },
          },
        });
        await syncStudentMapping(tx, id);
        await recordAudit(tx, {
          actor: auditActor(actor),
          action: "STUDENT_CREATED",
          targetType: "STUDENT",
          targetId: id,
          targetLabel: input.email,
          summary: `Created student ${input.name} (${input.institutionalId})`,
          changes: {
            admissionNumber: input.admissionNumber,
            institutionalId: input.institutionalId,
            academicStatus: input.academicStatus,
            accountStatus: input.accountStatus,
          },
        });
      },
      { isolationLevel: "Serializable" },
    );
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === "P2002") throw AppError.conflict("Login email, admission number or student ID already exists");
      if (err.code === "P2034") throw AppError.conflict("The change conflicted with another update. Please retry.");
    }
    throw err;
  }

  if (input.accountStatus === "INVITED") await sendInvitationEmail({ id, email: input.email, name: input.name });
  return { id };
}

export async function updateStudent(actor: Actor, id: string, input: UpdateStudentInput): Promise<void> {
  await authorizeStudentWrite(actor, id);
  await assertDepartment(input.departmentId);
  await assertNoDuplicates({ institutionalId: input.institutionalId, admissionNumber: input.admissionNumber }, id);
  const mayEditContacts = await canViewStudentContacts(actor, id).then(
    async (viewable) => viewable && (await canAccessModule(actor, MODULE, "MANAGE")),
  );

  try {
    await prisma.$transaction(async (tx) => {
      const before = await tx.user.findUnique({
        where: { id },
        include: { profile: true, studentProfile: { include: { section: { select: { name: true } } } } },
      });
      if (!before?.studentProfile) throw AppError.notFound("Student not found");
      const sp = before.studentProfile;
      const place = await resolveAssignment(
        tx,
        { departmentId: input.departmentId, sectionId: input.sectionId, admissionYear: input.admissionYear, semester: input.semester },
        { departmentId: before.profile?.departmentId ?? null, sectionId: sp.sectionId, admissionYear: sp.admissionYear, semester: sp.semester },
      );
      if (input.programId && input.sectionId && place.programId !== input.programId) throw AppError.validation("The section does not belong to the selected program");
      // Captures the pre-change mapping for students that predate mapping history.
      await syncStudentMapping(tx, id);

      await tx.user.update({ where: { id }, data: { name: input.name } });
      await tx.userProfile.upsert({
        where: { userId: id },
        create: { userId: id, institutionalId: input.institutionalId, departmentId: input.departmentId, phone: input.phone },
        update: { institutionalId: input.institutionalId, departmentId: input.departmentId, phone: input.phone },
      });
      await tx.studentProfile.update({
        where: { userId: id },
        data: {
          admissionNumber: input.admissionNumber,
          admissionYear: input.admissionYear,
          admissionDate: toDate(input.admissionDate),
          dateOfBirth: toDate(input.dateOfBirth),
          gender: input.gender,
          personalEmail: input.personalEmail,
          sectionId: place.sectionId,
          semester: place.semester,
          academicStatus: input.academicStatus,
          updatedById: actor.userId,
        },
      });
      await syncStudentMapping(tx, id);
      if (mayEditContacts) {
        await tx.guardianContact.deleteMany({ where: { studentUserId: id } });
        const rows = contactRows(input);
        if (rows.length) await tx.guardianContact.createMany({ data: rows.map((r) => ({ ...r, studentUserId: id })) });
      }

      const prev = {
        name: before.name,
        institutionalId: before.profile?.institutionalId ?? null,
        departmentId: before.profile?.departmentId ?? null,
        phone: before.profile?.phone ?? null,
        admissionNumber: sp.admissionNumber,
        admissionYear: sp.admissionYear,
        section: sp.section?.name ?? null,
        semester: sp.semester,
        personalEmail: sp.personalEmail,
      };
      const next = {
        name: input.name,
        institutionalId: input.institutionalId,
        departmentId: input.departmentId,
        phone: input.phone,
        admissionNumber: input.admissionNumber,
        admissionYear: input.admissionYear,
        section: place.sectionId ? (await tx.section.findUnique({ where: { id: place.sectionId }, select: { name: true } }))?.name ?? null : null,
        semester: input.semester,
        personalEmail: input.personalEmail,
      };
      const changed = (Object.keys(next) as (keyof typeof next)[]).filter((k) => prev[k] !== next[k]);
      const fields = [...changed.map(String), ...(mayEditContacts ? ["contacts"] : [])];
      await recordAudit(tx, {
        actor: auditActor(actor),
        action: "STUDENT_UPDATED",
        targetType: "STUDENT",
        targetId: id,
        targetLabel: before.email,
        summary: `Updated student ${before.email}: ${fields.join(", ") || "no field changes"}`,
        changes: {
          before: Object.fromEntries(changed.map((k) => [k, prev[k]])),
          after: Object.fromEntries(changed.map((k) => [k, next[k]])),
        },
      });
      if (sp.academicStatus !== input.academicStatus) {
        await recordStatusChange(tx, actor, id, before.email, sp.academicStatus, input.academicStatus);
      }
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw AppError.conflict("Admission number or student ID already exists");
    }
    throw err;
  }
}

async function recordStatusChange(
  tx: Prisma.TransactionClient,
  actor: Actor,
  id: string,
  email: string,
  from: AcademicStatus,
  to: AcademicStatus,
) {
  await recordAudit(tx, {
    actor: auditActor(actor),
    action: "STUDENT_ACADEMIC_STATUS_CHANGED",
    targetType: "STUDENT",
    targetId: id,
    targetLabel: email,
    summary: `Academic status for ${email}: ${ACADEMIC_STATUS_LABELS[from]} → ${ACADEMIC_STATUS_LABELS[to]}`,
    changes: { before: from, after: to },
  });
}

/** Changes academic standing only; the login account and every academic record are left untouched. */
export async function changeAcademicStatus(actor: Actor, id: string, to: AcademicStatus): Promise<void> {
  await authorizeStudentWrite(actor, id);
  await prisma.$transaction(async (tx) => {
    const student = await tx.studentProfile.findUnique({
      where: { userId: id },
      select: { academicStatus: true, user: { select: { email: true } } },
    });
    if (!student) throw AppError.notFound("Student not found");
    if (student.academicStatus === to) return;
    await tx.studentProfile.update({ where: { userId: id }, data: { academicStatus: to } });
    await recordStatusChange(tx, actor, id, student.user.email, student.academicStatus, to);
  });
}

// ---------- profile ----------

/** `auditContactViews: false` is for callers that never show the contacts (e.g. the profile PDF), so no contact view is logged. */
export async function getStudentProfile(actor: Actor, id: string, options: { auditContactViews?: boolean } = {}) {
  await authorizeStudentRead(actor, id);
  const user = await prisma.user.findUnique({
    where: { id },
    include: {
      profile: { include: { department: { include: { school: { select: { id: true, name: true } } } } } },
      studentProfile: { include: { contacts: true, section: { select: { name: true, expectedGraduationYear: true, program: { select: { id: true, name: true, code: true } } } } } },
    },
  });
  if (!user?.studentProfile) throw AppError.notFound("Student not found");
  const sp = user.studentProfile;

  const contactsVisible = await canViewStudentContacts(actor, id);
  const view = (type: "GUARDIAN" | "EMERGENCY"): ContactView | null => {
    const c = sp.contacts.find((x) => x.contactType === type);
    return c ? { name: c.name, relationship: c.relationship, phone: c.phone, email: c.email } : null;
  };

  if (contactsVisible && actor.userId !== id && options.auditContactViews !== false) {
    await prisma.$transaction((tx) =>
      recordAudit(tx, {
        actor: auditActor(actor),
        action: "STUDENT_CONTACTS_VIEWED",
        targetType: "STUDENT",
        targetId: id,
        targetLabel: user.email,
        summary: `Viewed guardian and emergency contacts of ${user.email}`,
      }),
    );
  }

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    image: user.image,
    phone: user.profile?.phone ?? null,
    institutionalId: user.profile?.institutionalId ?? null,
    department: user.profile?.department
      ? { id: user.profile.department.id, name: user.profile.department.name, code: user.profile.department.code }
      : null,
    school: user.profile?.department?.school ?? null,
    accountStatus: user.profile?.status ?? "PENDING_ACTIVATION",
    lastLoginAt: user.profile?.lastLoginAt ?? null,
    admissionNumber: sp.admissionNumber,
    admissionYear: sp.admissionYear,
    admissionDate: sp.admissionDate,
    dateOfBirth: sp.dateOfBirth,
    gender: sp.gender,
    personalEmail: sp.personalEmail,
    program: sp.section?.program ?? null,
    sectionId: sp.sectionId,
    section: sp.section?.name ?? null,
    /** Expected graduation year of the student's section, when configured. */
    expectedGraduationYear: sp.section?.expectedGraduationYear ?? null,
    semester: sp.semester,
    academicStatus: sp.academicStatus,
    createdAt: user.createdAt,
    contactsVisible,
    guardian: contactsVisible ? view("GUARDIAN") : null,
    emergency: contactsVisible ? view("EMERGENCY") : null,
    /** What the viewer may do; the server re-checks every write. */
    can: {
      edit: await canWrite(actor, id, "EDIT"),
      account: await canAccessModule(actor, "user-management", "EDIT"),
      manageContacts: contactsVisible && (await canAccessModule(actor, MODULE, "MANAGE")),
      photo: actor.userId === id || (await canWrite(actor, id, "EDIT")) || (await canAccessModule(actor, "user-management", "EDIT")),
    },
  };
}

async function canWrite(actor: Actor, id: string, action: "EDIT") {
  try {
    await authorizeStudentWrite(actor, id, action);
    return true;
  } catch {
    return false;
  }
}

export type StudentProfileView = Awaited<ReturnType<typeof getStudentProfile>>;

const TIMELINE_ACTIONS: Record<string, { kind: TimelineEvent["kind"]; title: string }> = {
  STUDENT_CREATED: { kind: "admission", title: "Admitted" },
  STUDENT_UPDATED: { kind: "profile", title: "Profile updated" },
  STUDENT_ACADEMIC_STATUS_CHANGED: { kind: "status", title: "Academic status changed" },
  USER_PHOTO_UPLOADED: { kind: "photo", title: "Photo added" },
  USER_PHOTO_REPLACED: { kind: "photo", title: "Photo replaced" },
  USER_PHOTO_REMOVED: { kind: "photo", title: "Photo removed" },
  USER_STATUS_CHANGED: { kind: "account", title: "Account access changed" },
};

/**
 * Student-relevant events only: a whitelist of audit actions, not the audit log. Descriptions come
 * from stored summaries; who did it is shown only to viewers who may read the audit log.
 */
export async function getStudentTimeline(actor: Actor, id: string): Promise<TimelineEvent[]> {
  await authorizeStudentRead(actor, id);
  const [entries, showActor] = await Promise.all([
    listAuditForTarget(id, Object.keys(TIMELINE_ACTIONS)),
    canAccessModule(actor, "audit-logs", "VIEW"),
  ]);
  return entries.map((e) => {
    const meta = TIMELINE_ACTIONS[e.action];
    return {
      id: e.id,
      kind: meta.kind,
      title: meta.title,
      description: e.summary,
      at: e.createdAt,
      actor: showActor ? e.actorLabel : null,
      verification: null,
    };
  });
}

/** Moves students to another section of their own program and admission year. Mapping history keeps the previous section. */
export async function reassignSection(actor: Actor, input: { studentIds: string[]; sectionId: string }): Promise<{ moved: number }> {
  await authorizeModule(actor, MODULE, "EDIT");
  const ids = [...new Set(input.studentIds)];
  for (const id of ids) await authorizeStudentWrite(actor, id);

  return prisma.$transaction(async (tx) => {
    const section = await tx.section.findUnique({ where: { id: input.sectionId }, include: { program: true } });
    if (!section) throw AppError.validation("Section not found");
    if (!section.isActive || !section.program.isActive) throw AppError.validation("Archived sections cannot receive students");
    const students = await tx.studentProfile.findMany({
      where: { userId: { in: ids } },
      select: { userId: true, sectionId: true, admissionYear: true, section: { select: { programId: true } } },
    });
    if (students.length !== ids.length) throw AppError.validation("One or more students were not found");
    if (students.some((s) => s.section?.programId !== section.programId || s.admissionYear !== section.admissionYear)) {
      throw AppError.validation(`Only students of ${section.program.name} admitted in ${section.admissionYear} can be moved to Section ${section.name}`);
    }
    const moving = students.filter((s) => s.sectionId !== section.id);
    for (const s of moving) {
      await tx.studentProfile.update({ where: { userId: s.userId }, data: { sectionId: section.id } });
      await syncStudentMapping(tx, s.userId);
    }
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "STUDENTS_SECTION_REASSIGNED",
      targetType: "STRUCTURE",
      targetId: section.id,
      targetLabel: section.name,
      summary: `Moved ${moving.length} student(s) to Section ${section.name} of ${section.program.name} (admission year ${section.admissionYear})`,
      changes: { sectionId: section.id, studentIds: moving.map((s) => s.userId) },
    });
    return { moved: moving.length };
  });
}

/** How complete one student's profile is. Readable by whoever may read the student (a student: themself). */
export async function getProfileCompletion(actor: Actor, id: string): Promise<ProfileCompletion> {
  await authorizeStudentRead(actor, id);
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      profile: { select: { phone: true, photoKey: true } },
      studentProfile: { select: { personalEmail: true, dateOfBirth: true, gender: true, sectionId: true, semester: true, contacts: { select: { contactType: true } } } },
    },
  });
  const sp = user?.studentProfile;
  if (!sp) throw AppError.notFound("Student not found");
  return scoreProfileCompletion({
    photo: !!user?.profile?.photoKey,
    phone: !!user?.profile?.phone,
    personalEmail: !!sp.personalEmail,
    dateOfBirth: !!sp.dateOfBirth,
    gender: !!sp.gender,
    guardian: sp.contacts.some((c) => c.contactType === "GUARDIAN"),
    emergency: sp.contacts.some((c) => c.contactType === "EMERGENCY"),
    section: !!sp.sectionId && sp.semester !== null,
  });
}
