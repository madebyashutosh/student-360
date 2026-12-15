import type { Prisma } from "@/generated/prisma/client";
import type { prisma } from "@/lib/db/prisma";
import type { CascadeGroup, DeletionBlocker, DeletionResourceType, DeletionTarget } from "@/lib/deletion";
import { AppError } from "@/lib/errors/app-error";
import type { StructureKind } from "./shared";

type Db = Prisma.TransactionClient | typeof prisma;

export const STRUCTURE_DELETION_TYPE: Record<StructureKind, DeletionResourceType> = {
  schools: "school",
  departments: "department",
  programs: "program",
  sections: "section",
  semesters: "semester",
};

const ids = (rows: { id: string }[]) => rows.map((r) => r.id);
const blocker = (label: string, count: number): DeletionBlocker => ({ label, count });

/**
 * Impact of hard-deleting a structure record. Only a department has dependants that go with it (its semesters,
 * deleted by the service, and its alert thresholds, deleted by the database). Everything else that refers to a
 * structure record is restrictive and blocks the delete.
 */
export async function structureDeletionTarget(db: Db, kind: StructureKind, id: string): Promise<DeletionTarget & { code: string }> {
  const type = STRUCTURE_DELETION_TYPE[kind];
  switch (kind) {
    case "schools": {
      const row = await db.school.findUnique({ where: { id } });
      if (!row) throw AppError.notFound("School not found");
      return { type, id, name: row.code, code: row.code, cascade: [], blockers: [blocker("Departments", await db.department.count({ where: { schoolId: id } }))] };
    }
    case "departments": {
      const row = await db.department.findUnique({ where: { id } });
      if (!row) throw AppError.notFound("Department not found");
      const [semesters, alertConfigs, sections, subjects, exams, users, programs, offerings, calendars, rooms, thresholds] = await Promise.all([
        db.semester.findMany({ where: { departmentId: id }, select: { id: true } }),
        db.academicAlertConfig.findMany({ where: { departmentId: id }, select: { id: true } }),
        db.section.count({ where: { program: { departmentId: id } } }),
        db.subject.count({ where: { departmentId: id } }),
        db.examination.count({ where: { departmentId: id } }),
        db.userProfile.count({ where: { departmentId: id } }),
        db.program.count({ where: { departmentId: id } }),
        db.subjectOffering.count({ where: { departmentId: id } }),
        db.semesterCalendar.count({ where: { departmentId: id } }),
        db.academicRoom.count({ where: { departmentId: id } }),
        db.attendanceThreshold.count({ where: { departmentId: id } }),
      ]);
      const cascade: CascadeGroup[] = [
        { resourceType: "semester", label: "Semesters", ids: ids(semesters) },
        { resourceType: "academic_alert_config", label: "Pace-alert thresholds", ids: ids(alertConfigs) },
      ];
      return {
        type, id, name: row.code, code: row.code, cascade,
        blockers: [blocker("Programs", programs), blocker("Sections", sections), blocker("Subjects", subjects), blocker("Subject offerings", offerings), blocker("Examinations", exams), blocker("User profiles", users), blocker("Semester calendars", calendars), blocker("Academic rooms", rooms), blocker("Attendance thresholds", thresholds)],
      };
    }
    case "programs": {
      const row = await db.program.findUnique({ where: { id } });
      if (!row) throw AppError.notFound("Program not found");
      const [sections, offerings, exams, thresholds] = await Promise.all([
        db.section.count({ where: { programId: id } }),
        db.subjectOffering.count({ where: { programId: id } }),
        db.examination.count({ where: { programId: id } }),
        db.attendanceThreshold.count({ where: { programId: id } }),
      ]);
      return { type, id, name: row.code, code: row.code, cascade: [], blockers: [blocker("Sections", sections), blocker("Subject offerings", offerings), blocker("Examinations", exams), blocker("Attendance thresholds", thresholds)] };
    }
    case "sections": {
      const row = await db.section.findUnique({ where: { id } });
      if (!row) throw AppError.notFound("Section not found");
      const [students, mappings, offerings, sessions, plans, assignments, lectures, calendars] = await Promise.all([
        db.studentProfile.count({ where: { sectionId: id } }),
        db.studentAcademicMapping.count({ where: { sectionId: id } }),
        db.subjectOffering.count({ where: { sectionId: id } }),
        db.attendanceSession.count({ where: { sectionId: id } }),
        db.subjectLecturePlan.count({ where: { sectionId: id } }),
        db.facultySubjectAssignment.count({ where: { sectionId: id } }),
        db.lectureSession.count({ where: { sectionId: id } }),
        db.sectionCalendarAssignment.count({ where: { sectionId: id } }),
      ]);
      return {
        type, id, name: row.name, code: row.name, cascade: [],
        blockers: [blocker("Students", students), blocker("Academic mappings", mappings), blocker("Subject offerings", offerings), blocker("Attendance sessions", sessions), blocker("Lecture plans", plans), blocker("Faculty assignments", assignments), blocker("Lectures", lectures), blocker("Semester calendar assignments", calendars)],
      };
    }
    case "semesters": {
      const row = await db.semester.findUnique({ where: { id } });
      if (!row) throw AppError.notFound("Semester not found");
      const where = { departmentId: row.departmentId, semester: row.number };
      const [subjects, exams, allocations, students] = await Promise.all([
        db.subject.count({ where }),
        db.examination.count({ where }),
        db.subjectAllocation.count({ where: { semester: row.number, subject: { departmentId: row.departmentId } } }),
        db.studentProfile.count({ where: { semester: row.number, user: { profile: { departmentId: row.departmentId } } } }),
      ]);
      return { type, id, name: row.name, code: row.name, cascade: [], blockers: [blocker("Subjects", subjects), blocker("Examinations", exams), blocker("Subject allocations", allocations), blocker("Students", students)] };
    }
  }
}
