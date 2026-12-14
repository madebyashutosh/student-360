import { prisma } from "@/lib/db/prisma";
import { ROLE_GRANTS } from "@/lib/permissions/grants";
import { AppError } from "@/lib/errors/app-error";
import type { Actor, Permission } from "@/lib/permissions/types";
import { ACTION_LABELS, ROLE_META, ROLES, authorizeModule, canAccessModule, type ModuleAction, type Role } from "@/modules/access";
import { STRUCTURE_KINDS, type StructureKind } from "@/modules/institution/shared";
import { getStudentProfile } from "@/modules/students";
import { REFERENCE_LIST_LIMIT, type EntityReferenceSet, type ReferenceGroup, type ReferenceItem } from "./types";

const LIMIT = REFERENCE_LIST_LIMIT;

/** Modules whose data a module reads or links to; mirrors the dependencies documented in docs/architecture/references.md. */
export const MODULE_RELATIONS: Record<string, readonly string[]> = {
  students: ["academics", "attendance", "institution-structure"],
  academics: ["students", "subject-management", "institution-structure"],
  attendance: ["students", "subject-management", "academic-operations"],
  "subject-management": ["institution-structure", "academic-operations", "academics"],
  "academic-operations": ["subject-management", "attendance", "institution-structure"],
  "institution-structure": ["students", "subject-management", "user-management"],
  "user-management": ["module-management", "institution-structure", "students"],
  "module-management": ["user-management", "audit-logs"],
};

const INACTIVE = { tone: "neutral", text: "Inactive" } as const;
const ARCHIVED = { tone: "neutral", text: "Archived" } as const;

function group(key: string, label: string, count: number, items: ReferenceItem[], emptyText: string, extra: { description?: string; viewAllHref?: string } = {}): ReferenceGroup {
  return { key, label, count, items, emptyText, ...extra };
}

/** Links only appear for pages the viewer may open; otherwise the item is listed as plain text. */
const link = (allowed: boolean, href: string) => (allowed ? href : undefined);

async function access(actor: Actor, keys: string[]): Promise<Record<string, boolean>> {
  const entries = await Promise.all(keys.map(async (k) => [k, await canAccessModule(actor, k, "VIEW")] as const));
  return Object.fromEntries(entries);
}

const structureHref = (kind: StructureKind, id: string) => `/admin/structure?tab=references&kind=${kind}&id=${id}`;

/* ---------------------------------- user ---------------------------------- */

export async function getUserReferences(actor: Actor, userId: string): Promise<EntityReferenceSet> {
  await authorizeModule(actor, "user-management", "VIEW");
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      name: true,
      email: true,
      roles: { select: { role: true }, orderBy: { role: "asc" } },
      profile: { select: { institutionalId: true, department: { select: { id: true, code: true, name: true, isActive: true, school: { select: { id: true, name: true, isActive: true } } } } } },
      studentProfile: { select: { batchId: true, divisionId: true, batchRef: { select: { id: true, name: true, isActive: true } }, divisionRef: { select: { id: true, name: true, isActive: true } } } },
    },
  });
  if (!user) throw AppError.notFound("User not found");
  const can = await access(actor, ["module-management", "institution-structure", "students", "subject-management", "academic-operations"]);

  const [assignments, plans] = await Promise.all([
    prisma.facultySubjectAssignment.findMany({
      where: { facultyId: userId },
      select: { id: true, academicYear: true, subject: { select: { id: true, code: true, name: true, isActive: true } }, batch: { select: { name: true } }, division: { select: { name: true } } },
      orderBy: [{ academicYear: "desc" }, { createdAt: "desc" }],
      take: LIMIT,
    }),
    prisma.subjectLecturePlan.findMany({
      where: { facultyId: userId },
      select: { id: true, academicYear: true, subject: { select: { code: true, name: true } }, division: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: LIMIT,
    }),
  ]);
  const [assignmentCount, planCount] = await Promise.all([prisma.facultySubjectAssignment.count({ where: { facultyId: userId } }), prisma.subjectLecturePlan.count({ where: { facultyId: userId } })]);

  const dept = user.profile?.department;
  const placement: ReferenceItem[] = [];
  if (dept) {
    placement.push({ id: dept.id, label: dept.name, sublabel: `Department · ${dept.code}`, href: link(can["institution-structure"], structureHref("departments", dept.id)), badge: dept.isActive ? undefined : INACTIVE, unavailable: !dept.isActive });
    if (dept.school) placement.push({ id: dept.school.id, label: dept.school.name, sublabel: "School", href: link(can["institution-structure"], structureHref("schools", dept.school.id)), badge: dept.school.isActive ? undefined : INACTIVE, unavailable: !dept.school.isActive });
  }
  const sp = user.studentProfile;
  if (sp?.batchRef) placement.push({ id: sp.batchRef.id, label: sp.batchRef.name, sublabel: "Batch", href: link(can["institution-structure"], structureHref("batches", sp.batchRef.id)), badge: sp.batchRef.isActive ? undefined : INACTIVE, unavailable: !sp.batchRef.isActive });
  if (sp?.divisionRef) placement.push({ id: sp.divisionRef.id, label: `Division ${sp.divisionRef.name}`, sublabel: "Division", href: link(can["institution-structure"], structureHref("divisions", sp.divisionRef.id)), badge: sp.divisionRef.isActive ? undefined : INACTIVE, unavailable: !sp.divisionRef.isActive });

  const groups: ReferenceGroup[] = [
    group("roles", "Assigned roles", user.roles.length, user.roles.map((r) => ({ id: r.role, label: ROLE_META[r.role].label, sublabel: ROLE_META[r.role].description, href: link(can["module-management"], `/admin/access?tab=roles&role=${r.role}`) })), "No roles are assigned to this user."),
    group("assignments", "Institutional assignments", placement.length, placement, "This user is not placed in a department, batch or division."),
  ];
  if (user.studentProfile) {
    groups.push(group("student", "Student profile", 1, [{ id: userId, label: user.name || user.email, sublabel: "Student profile", href: link(can.students, `/students/${userId}`) }], ""));
  }
  if (user.roles.some((r) => r.role === "FACULTY" || r.role === "HOD_DEAN") || assignmentCount > 0) {
    groups.push(
      group(
        "responsibilities",
        "Teaching responsibilities",
        assignmentCount,
        assignments.map((a) => ({ id: a.id, label: `${a.subject.code} · ${a.subject.name}`, sublabel: `${a.batch.name} / ${a.division.name} · ${a.academicYear}`, href: link(can["subject-management"], `/subjects/${a.subject.id}?tab=references`), badge: a.subject.isActive ? undefined : ARCHIVED, unavailable: !a.subject.isActive })),
        "No subjects are assigned to this user.",
      ),
      group(
        "plans",
        "Division lecture plans",
        planCount,
        plans.map((p) => ({ id: p.id, label: `${p.subject.code} · ${p.subject.name}`, sublabel: `Division ${p.division.name} · ${p.academicYear}`, href: link(can["academic-operations"], `/academic-operations/plans/${p.id}`) })),
        "This user is not the faculty on any division plan.",
      ),
    );
  }
  return { entity: { type: "user", label: user.name || user.email, href: `/admin/users/${userId}` }, groups };
}

/* --------------------------------- student -------------------------------- */

/** Scope and sensitivity follow the student profile itself: whoever may open the profile may see these links. Conduct and contacts are never listed. */
export async function getStudentReferences(actor: Actor, studentId: string): Promise<EntityReferenceSet> {
  await getStudentProfile(actor, studentId);
  const can = await access(actor, ["academics", "attendance", "institution-structure", "subject-management"]);
  const sp = await prisma.studentProfile.findUnique({
    where: { userId: studentId },
    select: {
      semester: true,
      user: { select: { name: true, email: true, profile: { select: { department: { select: { id: true, name: true, isActive: true } } } } } },
      batchRef: { select: { id: true, name: true, isActive: true, program: { select: { id: true, name: true, isActive: true } } } },
      divisionRef: { select: { id: true, name: true, isActive: true } },
      allocations: { select: { id: true, semester: true, subject: { select: { id: true, code: true, name: true, isActive: true } } }, orderBy: [{ semester: "desc" }], take: LIMIT },
      _count: { select: { results: true, attendanceRecords: true, allocations: true, mappings: true } },
    },
  });
  if (!sp) throw AppError.notFound("Student not found");
  const placement: ReferenceItem[] = [];
  const dept = sp.user.profile?.department;
  if (dept) placement.push({ id: dept.id, label: dept.name, sublabel: "Department", href: link(can["institution-structure"], structureHref("departments", dept.id)), badge: dept.isActive ? undefined : INACTIVE, unavailable: !dept.isActive });
  if (sp.batchRef?.program) placement.push({ id: sp.batchRef.program.id, label: sp.batchRef.program.name, sublabel: "Program", href: link(can["institution-structure"], structureHref("programs", sp.batchRef.program.id)), badge: sp.batchRef.program.isActive ? undefined : INACTIVE, unavailable: !sp.batchRef.program.isActive });
  if (sp.batchRef) placement.push({ id: sp.batchRef.id, label: sp.batchRef.name, sublabel: "Batch", href: link(can["institution-structure"], structureHref("batches", sp.batchRef.id)), badge: sp.batchRef.isActive ? undefined : INACTIVE, unavailable: !sp.batchRef.isActive });
  if (sp.divisionRef) placement.push({ id: sp.divisionRef.id, label: `Division ${sp.divisionRef.name}`, sublabel: "Division", href: link(can["institution-structure"], structureHref("divisions", sp.divisionRef.id)), badge: sp.divisionRef.isActive ? undefined : INACTIVE, unavailable: !sp.divisionRef.isActive });

  const groups: ReferenceGroup[] = [group("placement", "Institutional placement", placement.length, placement, "The student is not placed in a batch or division yet.")];
  groups.push(
    group(
      "subjects",
      "Allocated subjects",
      sp._count.allocations,
      sp.allocations.map((a) => ({ id: a.id, label: `${a.subject.code} · ${a.subject.name}`, sublabel: `Semester ${a.semester}`, href: link(can["subject-management"], `/subjects/${a.subject.id}?tab=references`), badge: a.subject.isActive ? undefined : ARCHIVED, unavailable: !a.subject.isActive })),
      "No subjects are allocated to this student.",
    ),
    group("academics", "Academic records", sp._count.results, can.academics && sp._count.results ? [{ id: "results", label: `${sp._count.results} subject result(s)`, sublabel: "Marks, grades and SGPA / CGPA", href: `/academics/students/${studentId}` }] : [], can.academics ? "No results have been recorded yet." : "You do not have access to academic records."),
    group("attendance", "Attendance", sp._count.attendanceRecords, can.attendance && sp._count.attendanceRecords ? [{ id: "attendance", label: `${sp._count.attendanceRecords} attendance record(s)`, sublabel: "Subject-wise attendance and eligibility", href: `/attendance/students/${studentId}` }] : [], can.attendance ? "No attendance has been recorded yet." : "You do not have access to attendance."),
    group("history", "Placement history", sp._count.mappings, [], "No earlier batch or division mappings."),
  );
  return { entity: { type: "student", label: sp.user.name || sp.user.email, href: `/students/${studentId}` }, groups };
}

/* --------------------------------- subject -------------------------------- */

export async function getSubjectReferences(actor: Actor, subjectId: string): Promise<EntityReferenceSet> {
  await authorizeModule(actor, "subject-management", "VIEW");
  const subject = await prisma.subject.findUnique({
    where: { id: subjectId },
    select: {
      code: true,
      name: true,
      isActive: true,
      department: { select: { id: true, name: true, isActive: true } },
      prerequisites: { select: { prerequisite: { select: { id: true, code: true, name: true, isActive: true } } } },
      requiredBy: { select: { subject: { select: { id: true, code: true, name: true, isActive: true } } } },
    },
  });
  if (!subject) throw AppError.notFound("Subject not found");
  const can = await access(actor, ["institution-structure", "academic-operations", "academics", "attendance"]);
  const [offerings, versions, plans, results, allocations, sessions] = await Promise.all([
    prisma.subjectOffering.findMany({
      where: { subjectId },
      select: { id: true, semester: true, academicYear: true, status: true, department: { select: { id: true, name: true } }, program: { select: { id: true, name: true } }, batch: { select: { id: true, name: true } }, division: { select: { name: true } } },
      orderBy: [{ status: "asc" }, { semester: "asc" }],
      take: LIMIT,
    }),
    prisma.lecturePlanVersion.findMany({ where: { subjectId }, select: { id: true, version: true, title: true, status: true }, orderBy: { version: "desc" }, take: LIMIT }),
    prisma.subjectLecturePlan.findMany({ where: { subjectId }, select: { id: true, academicYear: true, semester: true, batch: { select: { name: true } }, division: { select: { name: true } }, version: { select: { version: true } } }, orderBy: { createdAt: "desc" }, take: LIMIT }),
    prisma.subjectResult.count({ where: { subjectId } }),
    prisma.subjectAllocation.count({ where: { subjectId } }),
    prisma.attendanceSession.count({ where: { subjectId } }),
  ]);
  const [offeringCount, versionCount, planCount] = await Promise.all([prisma.subjectOffering.count({ where: { subjectId } }), prisma.lecturePlanVersion.count({ where: { subjectId } }), prisma.subjectLecturePlan.count({ where: { subjectId } })]);

  const using = new Map<string, ReferenceItem>();
  for (const o of offerings.filter((x) => x.status === "ACTIVE")) {
    using.set(o.department.id, { id: o.department.id, label: o.department.name, sublabel: "Department", href: link(can["institution-structure"], structureHref("departments", o.department.id)) });
    if (o.program) using.set(o.program.id, { id: o.program.id, label: o.program.name, sublabel: "Program", href: link(can["institution-structure"], structureHref("programs", o.program.id)) });
  }
  const versionTone = { PUBLISHED: "success", DRAFT: "pending", ARCHIVED: "neutral" } as const;
  const statusText = { PUBLISHED: "Published", DRAFT: "Draft", ARCHIVED: "Archived" } as const;
  const subjectItem = (s: { id: string; code: string; name: string; isActive: boolean }): ReferenceItem => ({ id: s.id, label: `${s.code} · ${s.name}`, href: s.isActive ? `/subjects/${s.id}?tab=references` : undefined, badge: s.isActive ? undefined : ARCHIVED, unavailable: !s.isActive });
  const canEditPlans = await canAccessModule(actor, "subject-management", "EDIT");

  const groups: ReferenceGroup[] = [
    group("department", "Home department", 1, [{ id: subject.department.id, label: subject.department.name, href: link(can["institution-structure"], structureHref("departments", subject.department.id)), badge: subject.department.isActive ? undefined : INACTIVE, unavailable: !subject.department.isActive }], ""),
    group(
      "offerings",
      "Academic offerings",
      offeringCount,
      offerings.map((o) => ({
        id: o.id,
        label: [o.department.name, o.program?.name, o.batch?.name, o.division ? `Division ${o.division.name}` : null].filter(Boolean).join(" › "),
        sublabel: `Semester ${o.semester} · ${o.academicYear ?? "all years"}`,
        badge: o.status === "ACTIVE" ? { tone: "success", text: "Active" } : ARCHIVED,
        unavailable: o.status !== "ACTIVE",
      })),
      "This subject is not offered anywhere yet.",
      { viewAllHref: `/subjects?tab=offerings&subjectId=${subjectId}` },
    ),
    group("using", "Departments and programs using it", using.size, [...using.values()], "No active offering uses this subject."),
    group(
      "versions",
      "Lecture plan versions",
      canEditPlans ? versionCount : versions.filter((v) => v.status === "PUBLISHED").length,
      versions.filter((v) => canEditPlans || v.status === "PUBLISHED").map((v) => ({ id: v.id, label: `Version ${v.version} · ${v.title}`, href: `/subjects/${subjectId}?tab=plans&version=${v.id}`, badge: { tone: versionTone[v.status], text: statusText[v.status] }, unavailable: v.status === "ARCHIVED" })),
      "No lecture plan version has been published.",
    ),
    group(
      "plans",
      "Division lecture plans",
      planCount,
      plans.map((p) => ({ id: p.id, label: `${p.batch.name} / ${p.division.name} · ${p.academicYear}`, sublabel: `Semester ${p.semester}${p.version ? ` · from version ${p.version.version}` : " · custom plan"}`, href: link(can["academic-operations"], `/academic-operations/plans/${p.id}`) })),
      "No division has a lecture plan for this subject.",
    ),
    group("prerequisites", "Prerequisites", subject.prerequisites.length, subject.prerequisites.map((p) => subjectItem(p.prerequisite)), "This subject has no prerequisites."),
    group("required-by", "Required by", subject.requiredBy.length, subject.requiredBy.map((p) => subjectItem(p.subject)), "No subject requires this one."),
    group("records", "Related academic records", results + allocations + sessions, [
      ...(allocations ? [{ id: "alloc", label: `${allocations} student allocation(s)`, href: link(can.academics, "/academics") }] : []),
      ...(results ? [{ id: "results", label: `${results} result(s)`, href: link(can.academics, "/academics/marks") }] : []),
      ...(sessions ? [{ id: "sessions", label: `${sessions} attendance session(s)`, href: link(can.attendance, "/attendance") }] : []),
    ], "No student records refer to this subject. Only counts are shown; open the module to see students."),
  ];
  return { entity: { type: "subject", label: `${subject.code} · ${subject.name}`, href: `/subjects/${subjectId}` }, groups };
}

/** One group-less read for the catalogue-level References tab: where subjects are used across the institution. */
export async function getCatalogueReferences(actor: Actor): Promise<ReferenceGroup[]> {
  await authorizeModule(actor, "subject-management", "VIEW");
  const can = await access(actor, ["institution-structure"]);
  const [departments, programs] = await Promise.all([
    prisma.department.findMany({ where: { offerings: { some: { status: "ACTIVE" } } }, select: { id: true, name: true, _count: { select: { offerings: { where: { status: "ACTIVE" } } } } }, orderBy: { name: "asc" }, take: 100 }),
    prisma.program.findMany({ where: { offerings: { some: { status: "ACTIVE" } } }, select: { id: true, name: true, department: { select: { name: true } }, _count: { select: { offerings: { where: { status: "ACTIVE" } } } } }, orderBy: { name: "asc" }, take: 100 }),
  ]);
  return [
    group("departments", "Departments offering subjects", departments.length, departments.map((d) => ({ id: d.id, label: d.name, sublabel: `${d._count.offerings} active offering(s)`, href: `/subjects?tab=offerings&departmentId=${d.id}` })), "No department has an active offering."),
    group("programs", "Programs offering subjects", programs.length, programs.map((p) => ({ id: p.id, label: p.name, sublabel: `${p.department.name} · ${p._count.offerings} active offering(s)`, href: link(can["institution-structure"], structureHref("programs", p.id)) })), "No program-specific offerings exist. Offerings may be narrowed to a program."),
  ];
}

/* ------------------------- lecture plan version --------------------------- */

export async function getVersionReferences(actor: Actor, versionId: string): Promise<EntityReferenceSet> {
  await authorizeModule(actor, "subject-management", "VIEW");
  const v = await prisma.lecturePlanVersion.findUnique({
    where: { id: versionId },
    select: {
      version: true,
      title: true,
      status: true,
      subject: { select: { id: true, code: true, name: true, isActive: true, departmentId: true } },
      basedOn: { select: { id: true, version: true, status: true } },
      derivedVersions: { select: { id: true, version: true, status: true }, orderBy: { version: "asc" } },
      plans: { select: { id: true, academicYear: true, batch: { select: { name: true } }, division: { select: { name: true } } }, take: LIMIT },
      _count: { select: { plans: true } },
    },
  });
  if (!v) throw AppError.notFound("Lecture plan version not found");
  if (v.status !== "PUBLISHED" && !(await canAccessModule(actor, "subject-management", "EDIT"))) throw AppError.notFound("Lecture plan version not found");
  const can = await access(actor, ["academic-operations"]);
  const href = (id: string) => `/subjects/${v.subject.id}?tab=plans&version=${id}`;
  return {
    entity: { type: "lecture-plan-version", label: `${v.subject.code} · Version ${v.version}`, href: href(versionId) },
    groups: [
      group("subject", "Subject", 1, [{ id: v.subject.id, label: `${v.subject.code} · ${v.subject.name}`, href: `/subjects/${v.subject.id}`, badge: v.subject.isActive ? undefined : ARCHIVED }], ""),
      group("lineage", "Based on / revised by", (v.basedOn ? 1 : 0) + v.derivedVersions.length, [...(v.basedOn ? [{ id: v.basedOn.id, label: `Version ${v.basedOn.version}`, sublabel: "Based on", href: href(v.basedOn.id) }] : []), ...v.derivedVersions.map((d) => ({ id: d.id, label: `Version ${d.version}`, sublabel: "Revised as", href: href(d.id) }))], "This version has no earlier or later revision."),
      group("plans", "Division plans started from this version", v._count.plans, v.plans.map((p) => ({ id: p.id, label: `${p.batch.name} / ${p.division.name}`, sublabel: p.academicYear, href: link(can["academic-operations"], `/academic-operations/plans/${p.id}`) })), "No division plan has been created from this version."),
    ],
  };
}

/* ----------------------------- institutional structure -------------------- */

export async function getStructureReferences(actor: Actor, kind: StructureKind, id: string): Promise<EntityReferenceSet> {
  await authorizeModule(actor, "institution-structure", "VIEW");
  const can = await access(actor, ["students", "subject-management", "user-management"]);
  const ref = (k: StructureKind, x: { id: string; isActive: boolean }, label: string, sublabel: string): ReferenceItem => ({ id: x.id, label, sublabel, href: structureHref(k, x.id), badge: x.isActive ? undefined : INACTIVE, unavailable: !x.isActive });
  const offeringItems = async (where: object, total: number) => {
    const rows = await prisma.subjectOffering.findMany({ where: { status: "ACTIVE", ...where }, select: { id: true, semester: true, subject: { select: { id: true, code: true, name: true } } }, orderBy: { subject: { code: "asc" } }, take: LIMIT });
    return group("subjects", "Associated subjects", total, rows.map((o) => ({ id: o.id, label: `${o.subject.code} · ${o.subject.name}`, sublabel: `Semester ${o.semester}`, href: link(can["subject-management"], `/subjects/${o.subject.id}?tab=references`) })), "No subject is offered here.");
  };
  const activeOfferings = (where: object) => prisma.subjectOffering.count({ where: { status: "ACTIVE", ...where } });
  const studentsGroup = (count: number, qs: string) => group("students", "Students", count, count && can.students ? [{ id: "students", label: `${count} student(s)`, sublabel: qs ? "Open the filtered student list" : "Open a batch to see its students", href: qs ? `/students?${qs}` : undefined }] : [], can.students ? "No students are placed here." : "You do not have access to student records.");

  switch (kind) {
    case "schools": {
      const s = await prisma.school.findUnique({ where: { id }, select: { code: true, name: true, departments: { select: { id: true, code: true, name: true, isActive: true }, orderBy: { name: "asc" } } } });
      if (!s) throw AppError.notFound("School not found");
      const students = await prisma.studentProfile.count({ where: { user: { profile: { department: { schoolId: id } } } } });
      return { entity: { type: "structure", label: `${s.code} · ${s.name}`, href: structureHref(kind, id) }, groups: [
        group("children", "Departments", s.departments.length, s.departments.map((d) => ref("departments", d, d.name, d.code)), "This school has no departments."),
        studentsGroup(students, `school=${id}`),
        await offeringGroup(await offeringItems({ department: { schoolId: id } }, await activeOfferings({ department: { schoolId: id } }))),
      ] };
    }
    case "departments": {
      const d = await prisma.department.findUnique({ where: { id }, select: { code: true, name: true, school: { select: { id: true, name: true, isActive: true } }, programs: { select: { id: true, code: true, name: true, isActive: true }, orderBy: { name: "asc" } }, batches: { select: { id: true, name: true, isActive: true, admissionYear: true }, orderBy: { admissionYear: "desc" } }, semesters: { select: { id: true, number: true, isActive: true }, orderBy: { number: "asc" } }, _count: { select: { profiles: true } } } });
      if (!d) throw AppError.notFound("Department not found");
      const students = await prisma.studentProfile.count({ where: { user: { profile: { departmentId: id } } } });
      const staff = d._count.profiles - students;
      return { entity: { type: "structure", label: `${d.code} · ${d.name}`, href: structureHref(kind, id) }, groups: [
        group("parent", "School", d.school ? 1 : 0, d.school ? [ref("schools", d.school, d.school.name, "Parent school")] : [], "This department is not part of a school."),
        group("programs", "Programs", d.programs.length, d.programs.map((p) => ref("programs", p, p.name, p.code)), "No programs are defined. Programs are optional."),
        group("children", "Batches", d.batches.length, d.batches.map((b) => ref("batches", b, b.name, `Admission ${b.admissionYear}`)), "This department has no batches."),
        group("periods", "Semesters", d.semesters.length, d.semesters.map((m) => ref("semesters", m, `Semester ${m.number}`, "Academic period")), "No semesters are configured."),
        studentsGroup(students, `dept=${id}`),
        group("staff", "Staff and other users", Math.max(0, staff), Math.max(0, staff) && can["user-management"] ? [{ id: "users", label: `${staff} user(s)`, href: `/admin/users?department=${id}` }] : [], "No staff are assigned to this department."),
        await offeringGroup(await offeringItems({ departmentId: id }, await activeOfferings({ departmentId: id }))),
      ] };
    }
    case "programs": {
      const p = await prisma.program.findUnique({ where: { id }, select: { code: true, name: true, department: { select: { id: true, name: true, isActive: true } }, batches: { select: { id: true, name: true, isActive: true, admissionYear: true }, orderBy: { admissionYear: "desc" } } } });
      if (!p) throw AppError.notFound("Program not found");
      const students = await prisma.studentProfile.count({ where: { batchRef: { programId: id } } });
      return { entity: { type: "structure", label: `${p.code} · ${p.name}`, href: structureHref(kind, id) }, groups: [
        group("parent", "Department", 1, [ref("departments", p.department, p.department.name, "Parent department")], ""),
        group("children", "Batches", p.batches.length, p.batches.map((b) => ref("batches", b, b.name, `Admission ${b.admissionYear}`)), "No batch is assigned to this program."),
        studentsGroup(students, ""),
        await offeringGroup(await offeringItems({ programId: id }, await activeOfferings({ programId: id }))),
      ] };
    }
    case "batches": {
      const b = await prisma.batch.findUnique({ where: { id }, select: { name: true, admissionYear: true, department: { select: { id: true, name: true, isActive: true } }, program: { select: { id: true, name: true, isActive: true } }, divisions: { select: { id: true, name: true, isActive: true }, orderBy: { name: "asc" } }, _count: { select: { students: true } } } });
      if (!b) throw AppError.notFound("Batch not found");
      return { entity: { type: "structure", label: `${b.name} (${b.admissionYear})`, href: structureHref(kind, id) }, groups: [
        group("parent", "Department and program", 1 + (b.program ? 1 : 0), [ref("departments", b.department, b.department.name, "Department"), ...(b.program ? [ref("programs", b.program, b.program.name, "Program")] : [])], ""),
        group("children", "Divisions", b.divisions.length, b.divisions.map((d) => ref("divisions", d, `Division ${d.name}`, "Section")), "This batch has no divisions."),
        studentsGroup(b._count.students, `batch=${encodeURIComponent(b.name)}`),
        await offeringGroup(await offeringItems({ batchId: id }, await activeOfferings({ batchId: id }))),
      ] };
    }
    case "divisions": {
      const d = await prisma.division.findUnique({ where: { id }, select: { name: true, batch: { select: { id: true, name: true, isActive: true, department: { select: { id: true, name: true, isActive: true } } } }, _count: { select: { students: true } } } });
      if (!d) throw AppError.notFound("Division not found");
      return { entity: { type: "structure", label: `Division ${d.name} · ${d.batch.name}`, href: structureHref(kind, id) }, groups: [
        group("parent", "Batch and department", 2, [ref("batches", d.batch, d.batch.name, "Batch"), ref("departments", d.batch.department, d.batch.department.name, "Department")], ""),
        studentsGroup(d._count.students, `batch=${encodeURIComponent(d.batch.name)}&division=${encodeURIComponent(d.name)}`),
        await offeringGroup(await offeringItems({ divisionId: id }, await activeOfferings({ divisionId: id }))),
      ] };
    }
    case "semesters": {
      const m = await prisma.semester.findUnique({ where: { id }, select: { number: true, name: true, department: { select: { id: true, name: true, isActive: true } } } });
      if (!m) throw AppError.notFound("Semester not found");
      const where = { departmentId: m.department.id, semester: m.number };
      return { entity: { type: "structure", label: `${m.name} · ${m.department.name}`, href: structureHref(kind, id) }, groups: [
        group("parent", "Department", 1, [ref("departments", m.department, m.department.name, "Parent department")], ""),
        await offeringGroup(await offeringItems(where, await activeOfferings(where))),
      ] };
    }
  }
}

const offeringGroup = async (g: ReferenceGroup) => g;

export function isStructureKind(value: string): value is StructureKind {
  return (STRUCTURE_KINDS as readonly string[]).includes(value);
}

/* ------------------------- roles, modules, permissions -------------------- */

export async function getRoleReferences(actor: Actor, role: Role): Promise<EntityReferenceSet> {
  await authorizeModule(actor, "module-management", "VIEW");
  if (!ROLES.includes(role)) throw AppError.notFound("Role not found");
  const can = await access(actor, ["user-management"]);
  const [users, userCount, grants] = await Promise.all([
    prisma.userRole.findMany({ where: { role }, select: { user: { select: { id: true, name: true, email: true, profile: { select: { status: true } } } } }, orderBy: { user: { name: "asc" } }, take: LIMIT }),
    prisma.userRole.count({ where: { role } }),
    prisma.rolePermission.findMany({ where: { role, module: { enabled: true } }, select: { moduleKey: true, action: true, module: { select: { name: true, route: true } } }, orderBy: { moduleKey: "asc" } }),
  ]);
  const byModule = new Map<string, { name: string; route: string; actions: ModuleAction[] }>();
  for (const g of grants) byModule.set(g.moduleKey, { name: g.module.name, route: g.module.route, actions: [...(byModule.get(g.moduleKey)?.actions ?? []), g.action] });
  const modules = [...byModule.entries()];
  return {
    entity: { type: "role", label: ROLE_META[role].label, href: `/admin/access?tab=roles&role=${role}` },
    groups: [
      group("users", "Assigned users", userCount, users.map(({ user }) => ({ id: user.id, label: user.name || user.email, sublabel: user.email, href: link(can["user-management"], `/admin/users/${user.id}`), badge: user.profile && user.profile.status !== "ACTIVE" ? { tone: "neutral", text: user.profile.status.toLowerCase().replace("_", " ") } : undefined })), "No user holds this role.", { viewAllHref: can["user-management"] ? `/admin/users?role=${role}` : undefined }),
      group("permissions", "Permissions", grants.length, modules.flatMap(([key, m]) => m.actions.map((a) => ({ id: `${key}:${a}`, label: `${m.name} · ${ACTION_LABELS[a]}`, href: `/admin/access?tab=permissions&module=${key}&action=${a}` }))).slice(0, LIMIT * 4), "This role has no permissions."),
      group("modules", "Accessible modules", modules.length, modules.map(([key, m]) => ({ id: key, label: m.name, sublabel: m.actions.map((a) => ACTION_LABELS[a]).join(", "), href: `/admin/access?tab=modules&module=${key}` })), "This role cannot open any module."),
    ],
  };
}

export async function getModuleReferences(actor: Actor, moduleKey: string): Promise<EntityReferenceSet> {
  await authorizeModule(actor, "module-management", "VIEW");
  const mod = await prisma.appModule.findUnique({ where: { key: moduleKey }, select: { key: true, name: true, route: true, enabled: true, actions: true, permissions: { select: { role: true, action: true } } } });
  if (!mod) throw AppError.notFound("Module not found");
  const roles = new Map<Role, ModuleAction[]>();
  for (const p of mod.permissions) roles.set(p.role, [...(roles.get(p.role) ?? []), p.action]);
  const related = MODULE_RELATIONS[moduleKey] ?? [];
  const relatedMods = related.length ? await prisma.appModule.findMany({ where: { key: { in: [...related] } }, select: { key: true, name: true, enabled: true } }) : [];
  return {
    entity: { type: "module", label: mod.name, href: `/admin/access?tab=modules&module=${moduleKey}` },
    groups: [
      group("roles", "Roles with access", roles.size, [...roles.entries()].map(([r, a]) => ({ id: r, label: ROLE_META[r].label, sublabel: a.map((x) => ACTION_LABELS[x]).join(", "), href: `/admin/access?tab=roles&role=${r}` })), "No role can open this module."),
      group("permissions", "Permissions in this module", mod.actions.length, mod.actions.map((a) => ({ id: a, label: ACTION_LABELS[a], href: `/admin/access?tab=permissions&module=${moduleKey}&action=${a}` })), "This module defines no actions."),
      group("related", "Related modules", relatedMods.length, relatedMods.map((m) => ({ id: m.key, label: m.name, href: `/admin/access?tab=modules&module=${m.key}`, badge: m.enabled ? undefined : { tone: "neutral", text: "Disabled" }, unavailable: !m.enabled })), "This module has no declared dependencies."),
    ],
  };
}

export async function getPermissionReferences(actor: Actor, moduleKey: string, action: ModuleAction): Promise<EntityReferenceSet> {
  await authorizeModule(actor, "module-management", "VIEW");
  const mod = await prisma.appModule.findUnique({ where: { key: moduleKey }, select: { key: true, name: true, actions: true, enabled: true } });
  if (!mod || !mod.actions.includes(action)) throw AppError.notFound("Permission not found");
  const grants = await prisma.rolePermission.findMany({ where: { moduleKey, action }, select: { role: true }, orderBy: { role: "asc" } });
  const dependents = (await prisma.rolePermission.findMany({ where: { moduleKey, role: { in: grants.map((g) => g.role) } }, select: { role: true, action: true } })).filter((p) => p.action !== action);
  const siblings = [...new Set(dependents.map((d) => d.action))];
  return {
    entity: { type: "permission", label: `${mod.name} · ${ACTION_LABELS[action]}`, href: `/admin/access?tab=permissions&module=${moduleKey}&action=${action}` },
    groups: [
      group("module", "Applicable module", 1, [{ id: mod.key, label: mod.name, href: `/admin/access?tab=modules&module=${mod.key}`, badge: mod.enabled ? undefined : { tone: "neutral", text: "Disabled" }, unavailable: !mod.enabled }], ""),
      group("roles", "Roles granted this permission", grants.length, grants.map((g) => ({ id: g.role, label: ROLE_META[g.role].label, href: `/admin/access?tab=roles&role=${g.role}` })), "No role has this permission."),
      group("siblings", "Other actions these roles hold in the module", siblings.length, siblings.map((a) => ({ id: a, label: ACTION_LABELS[a], href: `/admin/access?tab=permissions&module=${moduleKey}&action=${a}` })), "These roles hold no other action in this module."),
    ],
  };
}

/* -------------------- Academic Records / Attendance landing -------------------- */

function departmentsInScope(actor: Actor, permission: Permission): string[] | undefined {
  const grants = actor.roles.flatMap((role) => ROLE_GRANTS[role]).filter((g) => g.permission === permission);
  if (grants.some((g) => g.scope === "all")) return undefined;
  return grants.some((g) => g.scope === "department") ? (actor.departmentIds ?? []) : [];
}

/** References for the Academic Records and Attendance landing pages: counts and labels only, never student-level data. */
export async function getAreaReferences(actor: Actor, area: "academics" | "attendance"): Promise<EntityReferenceSet> {
  await authorizeModule(actor, area, "VIEW");
  const permission: Permission = area === "academics" ? "academics:read" : "attendance:read";
  const scope = departmentsInScope(actor, permission);
  const can = await access(actor, ["subject-management", "institution-structure", "students", "academic-operations"]);
  const modules = await prisma.appModule.findMany({ where: { key: { in: [...(MODULE_RELATIONS[area] ?? [])] }, enabled: true }, select: { key: true, name: true, route: true } });
  const visible = (await Promise.all(modules.map(async (m) => ((await canAccessModule(actor, m.key, "VIEW")) ? m : null)))).filter((m) => m !== null);

  const deptWhere = scope ? { id: { in: scope } } : {};
  const departments = await prisma.department.findMany({
    where: deptWhere,
    select: {
      id: true,
      name: true,
      _count: { select: area === "academics" ? { examinations: true } : { batches: true } },
    },
    orderBy: { name: "asc" },
    take: 100,
  });
  const subjects = await prisma.subject.findMany({
    where: area === "academics"
      ? { results: { some: scope ? { student: { user: { profile: { departmentId: { in: scope } } } } } : {} } }
      : { attendanceSessions: { some: scope ? { batch: { departmentId: { in: scope } } } : {} } },
    select: { id: true, code: true, name: true, isActive: true, _count: { select: area === "academics" ? { results: true } : { attendanceSessions: true } } },
    orderBy: { code: "asc" },
    take: LIMIT,
  });
  const label = area === "academics" ? "Academic Records" : "Attendance";
  const countOf = (c: Record<string, number>) => Object.values(c)[0] ?? 0;
  return {
    entity: { type: area, label, href: `/${area}` },
    groups: [
      group("subjects", area === "academics" ? "Subjects with results" : "Subjects with attendance", subjects.length, subjects.map((x) => ({ id: x.id, label: `${x.code} · ${x.name}`, sublabel: `${countOf(x._count)} ${area === "academics" ? "result(s)" : "session(s)"}`, href: link(can["subject-management"], `/subjects/${x.id}`), unavailable: !x.isActive, badge: x.isActive ? undefined : INACTIVE })), area === "academics" ? "No subject has recorded results yet." : "No subject has attendance sessions yet."),
      group("departments", area === "academics" ? "Departments with examinations" : "Departments with batches", departments.length, departments.map((d) => ({ id: d.id, label: d.name, sublabel: `${countOf(d._count)} ${area === "academics" ? "examination(s)" : "batch(es)"}`, href: link(can["institution-structure"], structureHref("departments", d.id)) })), "No departments are in your scope."),
      group("modules", "Related modules", visible.length, visible.map((m) => ({ id: m.key, label: m.name, href: m.route })), "No related modules are available to you."),
    ],
  };
}

export async function getReferences(actor: Actor, type: string, id: string, qualifier?: string): Promise<EntityReferenceSet> {
  switch (type) {
    case "area": {
      if (id !== "academics" && id !== "attendance") throw AppError.notFound("Unknown area");
      return getAreaReferences(actor, id);
    }
    case "user": return getUserReferences(actor, id);
    case "student": return getStudentReferences(actor, id);
    case "subject": return getSubjectReferences(actor, id);
    case "lecture-plan-version": return getVersionReferences(actor, id);
    case "structure": {
      if (!qualifier || !isStructureKind(qualifier)) throw AppError.validation("Unknown structure kind");
      return getStructureReferences(actor, qualifier, id);
    }
    case "role": return getRoleReferences(actor, id as Role);
    case "module": return getModuleReferences(actor, id);
    case "permission": {
      if (!qualifier) throw AppError.validation("Choose an action");
      return getPermissionReferences(actor, id, qualifier as ModuleAction);
    }
    default: throw AppError.notFound("Unknown entity type");
  }
}

