import { prisma } from "@/lib/db/prisma";

export interface ClassFixture {
  departmentId: string;
  subjectId: string;
  sectionId: string;
  facultyId: string;
  createdById: string;
  academicYear: string;
  semester: number;
  /** YYYY-MM-DD */
  date: string;
  slot?: number;
  startMinutes?: number;
}

/** Puts one class on a teacher's timetable: the minimum calendar, slot and lecture rows. */
export async function addScheduledClass(f: ClassFixture) {
  const number = f.slot ?? 1;
  const calendar =
    (await prisma.semesterCalendar.findUnique({ where: { departmentId_academicYear_semester: { departmentId: f.departmentId, academicYear: f.academicYear, semester: f.semester } } })) ??
    (await prisma.semesterCalendar.create({ data: { departmentId: f.departmentId, academicYear: f.academicYear, semester: f.semester, startDate: new Date("2024-06-01"), endDate: new Date("2027-12-31"), workingDays: [1, 2, 3, 4, 5, 6], createdById: f.createdById } }));
  const start = f.startMinutes ?? 540 + (number - 1) * 60;
  const slot =
    (await prisma.academicTimeSlot.findUnique({ where: { calendarId_number: { calendarId: calendar.id, number } } })) ??
    (await prisma.academicTimeSlot.create({ data: { calendarId: calendar.id, number, startMinutes: start, endMinutes: start + 60 } }));
  const date = new Date(`${f.date}T00:00:00.000Z`);
  return prisma.lectureSession.create({
    data: { calendarId: calendar.id, subjectId: f.subjectId, sectionId: f.sectionId, semester: f.semester, academicYear: f.academicYear, facultyId: f.facultyId, type: "THEORY", date, originalDate: date, slotId: slot.id, startMinutes: slot.startMinutes, endMinutes: slot.endMinutes, createdById: f.createdById },
  });
}

/** Removes the timetable rows created for departments whose code starts with `tag`. */
export async function removeScheduledClasses(tag: string) {
  const dept = { department: { code: { startsWith: tag } } };
  await prisma.classProgress.deleteMany({ where: { lecture: { calendar: dept } } });
  await prisma.teachingProgressRecord.deleteMany({ where: { plan: { subject: dept } } });
  await prisma.lectureChange.deleteMany({ where: { session: { calendar: dept } } });
  await prisma.lectureSession.deleteMany({ where: { calendar: dept } });
  await prisma.sectionPlanSubtopic.deleteMany({ where: { plan: { subject: dept } } });
  await prisma.sectionPlanTopic.deleteMany({ where: { plan: { subject: dept } } });
  await prisma.subjectLecturePlan.deleteMany({ where: { subject: dept } });
  await prisma.academicTimeSlot.deleteMany({ where: { calendar: dept } });
  await prisma.semesterCalendar.deleteMany({ where: dept });
}
