import { DEMO_DOMAIN, CODE_PREFIX } from "./config";
import { log, prisma } from "./runtime";

/**
 * Removes demo data and nothing else. Everything is selected through demo identity: accounts on the demo email domain,
 * records created by those accounts or belonging to demo students, and structure whose code carries the DEMO- prefix.
 * The audit log is append-only and is left untouched. Shared catalogues (recognition categories, grading schemes,
 * institution-wide attendance threshold) are never removed.
 */
export async function resetDemo(): Promise<void> {
  const users = await prisma.user.findMany({ where: { email: { endsWith: `@${DEMO_DOMAIN}` } }, select: { id: true, studentProfile: { select: { userId: true } } } });
  const ids = users.map((u) => u.id);
  const studentIds = users.filter((u) => u.studentProfile).map((u) => u.id);
  const count = (label: string, n: number) => log(`  removed ${String(n).padStart(5)} ${label}`);

  // Stored files first, while the rows that point at them still exist.
  const { storage } = await import("@/lib/storage");
  const files: [string, { storageKey: string }[]][] = [
    ["placement-documents", await prisma.placementDocument.findMany({ where: { studentId: { in: studentIds } }, select: { storageKey: true } })],
    ["recognition-documents", await prisma.recognitionDocument.findMany({ where: { studentId: { in: studentIds } }, select: { storageKey: true } })],
    ["conduct-documents", await prisma.conductDocument.findMany({ where: { case: { studentId: { in: studentIds } } }, select: { storageKey: true } })],
    ["achievement-certificates", await prisma.eventDocument.findMany({ where: { eventId: null, OR: [{ studentId: { in: studentIds } }, { uploadedById: { in: ids } }] }, select: { storageKey: true } })],
    ["institutional-documents", await prisma.eventDocument.findMany({ where: { eventId: { not: null }, uploadedById: { in: ids } }, select: { storageKey: true } })],
  ];
  for (const [bucket, rows] of files) await Promise.all(rows.map((r) => storage.delete(bucket as never, r.storageKey).catch(() => undefined)));

  const departments = await prisma.department.findMany({ where: { code: { startsWith: CODE_PREFIX } }, select: { id: true } });
  const deptIds = departments.map((d) => d.id);
  const programs = await prisma.program.findMany({ where: { departmentId: { in: deptIds } }, select: { id: true } });
  const programIds = programs.map((p) => p.id);
  const subjects = await prisma.subject.findMany({ where: { departmentId: { in: deptIds } }, select: { id: true } });
  const subjectIds = subjects.map((s) => s.id);

  // Academic operations: progress and lectures first (they restrict plans, subjects and sections), then plans, calendars, rooms and master plan versions.
  const plans = await prisma.subjectLecturePlan.findMany({ where: { subjectId: { in: subjectIds } }, select: { id: true } });
  const planIds = plans.map((p) => p.id);
  await prisma.teachingProgressRecord.deleteMany({ where: { planId: { in: planIds } } });
  count("lectures", (await prisma.lectureSession.deleteMany({ where: { OR: [{ planId: { in: planIds } }, { subjectId: { in: subjectIds } }] } })).count);
  await prisma.timetableGeneration.deleteMany({ where: { calendar: { departmentId: { in: deptIds } } } });
  count("lecture plans", (await prisma.subjectLecturePlan.deleteMany({ where: { id: { in: planIds } } })).count);
  count("semester calendars", (await prisma.semesterCalendar.deleteMany({ where: { departmentId: { in: deptIds } } })).count);
  await prisma.facultyUnavailability.deleteMany({ where: { OR: [{ facultyId: { in: ids } }, { departmentId: { in: deptIds } }] } });
  await prisma.academicRoom.deleteMany({ where: { OR: [{ departmentId: { in: deptIds } }, { code: { startsWith: CODE_PREFIX } }] } });
  count("lecture plan versions", (await prisma.lecturePlanVersion.deleteMany({ where: { subjectId: { in: subjectIds } } })).count);

  count("conduct cases", (await prisma.conductCase.deleteMany({ where: { studentId: { in: studentIds } } })).count);
  count("events", (await prisma.event.deleteMany({ where: { createdById: { in: ids } } })).count);

  const exams = await prisma.examination.findMany({ where: { createdById: { in: ids } }, select: { id: true } });
  const examIds = exams.map((e) => e.id);
  await prisma.subjectResult.deleteMany({ where: { examinationId: { in: examIds } } });
  await prisma.marksImport.deleteMany({ where: { examinationId: { in: examIds } } });
  count("examinations", (await prisma.examination.deleteMany({ where: { id: { in: examIds } } })).count);

  count("attendance sessions", (await prisma.attendanceSession.deleteMany({ where: { createdById: { in: ids } } })).count);
  count("faculty assignments", (await prisma.facultySubjectAssignment.deleteMany({ where: { facultyId: { in: ids } } })).count);

  await prisma.attendanceThreshold.deleteMany({ where: { OR: [{ departmentId: { in: deptIds } }, { programId: { in: programIds } }, { createdById: { in: ids } }] } });

  // Students (and with them results, allocations, attendance, mentoring, achievements, placements, recognition).
  count("students", (await prisma.user.deleteMany({ where: { id: { in: studentIds } } })).count);

  await prisma.subjectPrerequisite.deleteMany({ where: { OR: [{ subjectId: { in: subjectIds } }, { prerequisiteId: { in: subjectIds } }] } }).catch(() => undefined);
  await prisma.subjectOffering.deleteMany({ where: { OR: [{ subjectId: { in: subjectIds } }, { departmentId: { in: deptIds } }] } });
  count("subjects", (await prisma.subject.deleteMany({ where: { id: { in: subjectIds } } })).count);

  count("sections", (await prisma.section.deleteMany({ where: { programId: { in: programIds } } })).count);
  count("programs", (await prisma.program.deleteMany({ where: { id: { in: programIds } } })).count);
  await prisma.semester.deleteMany({ where: { departmentId: { in: deptIds } } });
  count("departments", (await prisma.department.deleteMany({ where: { id: { in: deptIds } } })).count);
  count("schools", (await prisma.school.deleteMany({ where: { code: { startsWith: CODE_PREFIX } } })).count);

  const staff = ids.filter((id) => !studentIds.includes(id));
  count("staff accounts", (await prisma.user.deleteMany({ where: { id: { in: staff } } })).count);
  log("  the audit log was not modified");
}
