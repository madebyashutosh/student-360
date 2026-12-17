import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import type { Actor } from "@/lib/permissions/types";

/** Counts every SQL statement and its time, for the reporting performance measurements. Installed before the app's own client is first used. */
export const queryStats = { count: 0, ms: 0, log: [] as { q: string; ms: number }[], reset() { this.count = 0; this.ms = 0; this.log = []; } };

export function installCountingClient(): PrismaClient {
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
  const client = new PrismaClient({ adapter, log: [{ emit: "event", level: "query" }] });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (client as any).$on("query", (e: { duration: number; query: string }) => { queryStats.count++; queryStats.ms += e.duration; queryStats.log.push({ q: e.query.slice(0, 110).replace(/\s+/g, " "), ms: e.duration }); });
  (globalThis as unknown as { prisma?: PrismaClient }).prisma = client;
  return client;
}

const chunks = <T,>(rows: T[], size = 4000) => Array.from({ length: Math.ceil(rows.length / size) }, (_, i) => rows.slice(i * size, (i + 1) * size));
const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (s: string, n: number) => iso(new Date(Date.parse(`${s}T00:00:00Z`) + n * 86_400_000));

export interface Scale { departments: number; sectionsPerDept: number; subjectsPerDept: number; sessionsPerPlan: number }
export interface Fixture { tag: string; year: string; departmentIds: string[]; plans: number; sessions: number; lectures: number; admin: Actor; coordinator: Actor; faculty: Actor; cleanup: () => Promise<void> }

/** Representative reporting data: several departments with a running calendar, many sections, subjects, plans and lectures in every status. */
export async function buildFixture(db: PrismaClient, scale: Scale): Promise<Fixture> {
  const tag = `pf-${randomUUID().slice(0, 6)}`;
  const year = "2031-32";
  const today = iso(new Date());
  const start = addDays(today, -60);
  const users = Array.from({ length: 24 }, (_, i) => ({ id: randomUUID(), name: `${tag} f${i}`, email: `${tag}.f${i}@example.edu`, emailVerified: true }));
  await db.user.createMany({ data: users });
  const departmentIds: string[] = [];
  let plans = 0, sessions = 0, lectures = 0;
  for (let d = 0; d < scale.departments; d++) {
    const dept = await db.department.create({ data: { name: `${tag} D${d}`, code: `${tag}-D${d}` } });
    departmentIds.push(dept.id);
    const program = await db.program.create({ data: { departmentId: dept.id, code: `${tag}-P${d}`, name: `${tag} P${d}` } });
    const sections = await Promise.all(Array.from({ length: scale.sectionsPerDept }, (_, i) => db.section.create({ data: { programId: program.id, name: `S${i}`, admissionYear: 2024 } })));
    await db.subject.createMany({ data: Array.from({ length: scale.subjectsPerDept }, (_, i) => ({ id: randomUUID(), code: `${tag}-D${d}-${i}`, name: `Subject ${i}`, departmentId: dept.id, semester: 1, credits: 3 })) as never });
    const subjects = await db.subject.findMany({ where: { departmentId: dept.id }, select: { id: true } });
    const calendar = await db.semesterCalendar.create({ data: { departmentId: dept.id, academicYear: year, semester: 1, startDate: new Date(`${start}T00:00:00Z`), endDate: new Date(`${addDays(start, 200)}T00:00:00Z`), workingDays: [1, 2, 3, 4, 5, 6], lectureMinutes: 60, createdById: users[0].id } });
    await db.academicTimeSlot.createMany({ data: Array.from({ length: 6 }, (_, i) => ({ calendarId: calendar.id, number: i + 1, startMinutes: 540 + i * 60, endMinutes: 600 + i * 60 })) });
    const slots = await db.academicTimeSlot.findMany({ where: { calendarId: calendar.id }, orderBy: { number: "asc" } });
    await db.semesterWeeklySchedule.createMany({ data: [1, 2, 3, 4, 5, 6].flatMap((weekday) => slots.map((s) => ({ calendarId: calendar.id, weekday, slotId: s.id }))) });
    await db.sectionCalendarAssignment.createMany({ data: sections.map((s) => ({ calendarId: calendar.id, sectionId: s.id })) });

    const planRows: { id: string; subjectId: string; sectionId: string; facultyId: string }[] = [];
    for (const s of sections) for (const sub of subjects) planRows.push({ id: randomUUID(), subjectId: sub.id, sectionId: s.id, facultyId: users[(planRows.length * 7) % users.length].id });
    for (const c of chunks(planRows)) await db.subjectLecturePlan.createMany({ data: c.map((p) => ({ ...p, academicYear: year, semester: 1, createdById: users[0].id })) });
    const sessionRows = planRows.flatMap((p) => Array.from({ length: scale.sessionsPerPlan }, (_, i) => ({ id: randomUUID(), planId: p.id, sequence: i + 1, type: i % 4 === 3 ? ("PRACTICAL" as const) : ("THEORY" as const), topic: `Topic ${i + 1}` })));
    for (const c of chunks(sessionRows)) await db.plannedLectureSession.createMany({ data: c });
    const bySession = new Map(planRows.map((p) => [p.id, p]));
    const lectureRows = sessionRows.filter((s) => s.sequence <= Math.floor(scale.sessionsPerPlan * 0.75)).map((s) => {
      const p = bySession.get(s.planId)!;
      const date = addDays(start, s.sequence * 4 + (s.id.charCodeAt(0) % 3));
      const past = date < today;
      const roll = s.id.charCodeAt(1) % 20;
      const status = !past ? "SCHEDULED" : roll === 0 ? "CANCELLED" : roll === 1 ? "NOT_CONDUCTED" : roll === 2 ? "SCHEDULED" : "COMPLETED";
      return { id: randomUUID(), kind: "BASELINE" as const, plannedSessionId: s.id, planId: s.planId, calendarId: calendar.id, subjectId: p.subjectId, sectionId: p.sectionId, semester: 1, academicYear: year, facultyId: p.facultyId, type: s.type, date: new Date(`${date}T00:00:00Z`), slotId: slots[s.sequence % 6].id, startMinutes: slots[s.sequence % 6].startMinutes, endMinutes: slots[s.sequence % 6].endMinutes, status: status as "SCHEDULED", originalDate: new Date(`${date}T00:00:00Z`), actualDate: status === "COMPLETED" ? new Date(`${date}T00:00:00Z`) : null, createdById: users[0].id };
    });
    const extras = planRows.flatMap((p, i) => (i % 3 === 0 ? [{ id: randomUUID(), kind: "EXTRA" as const, planId: p.id, calendarId: calendar.id, subjectId: p.subjectId, sectionId: p.sectionId, semester: 1, academicYear: year, facultyId: p.facultyId, type: "THEORY" as const, topic: "Revision", date: new Date(`${addDays(start, 10 + (i % 30))}T00:00:00Z`), slotId: slots[0].id, startMinutes: 540, endMinutes: 600, status: (i % 2 ? "COMPLETED" : "SCHEDULED") as "SCHEDULED", originalDate: new Date(`${addDays(start, 10)}T00:00:00Z`), extraReason: "Revision", createdById: users[0].id }] : []));
    for (const c of chunks([...lectureRows, ...extras])) await db.lectureSession.createMany({ data: c as never });
    plans += planRows.length; sessions += sessionRows.length; lectures += lectureRows.length + extras.length;
  }
  const dept = { department: { code: { startsWith: tag } } };
  const actor = (name: string, role: Actor["roles"][number], depts: string[]): Actor => ({ userId: users[0].id, name, email: users[0].email, roles: [role], departmentIds: depts });
  return {
    tag, year, departmentIds, plans, sessions, lectures,
    admin: actor("admin", "ADMINISTRATOR", []),
    coordinator: actor("coord", "ACADEMIC_COORDINATOR", [departmentIds[0]]),
    faculty: { userId: users[3].id, name: "f3", email: users[3].email, roles: ["FACULTY"], departmentIds: [departmentIds[0]] },
    async cleanup() {
      await db.lectureSession.deleteMany({ where: { subject: dept } });
      await db.subjectLecturePlan.deleteMany({ where: { subject: dept } });
      await db.semesterCalendar.deleteMany({ where: dept });
      await db.subject.deleteMany({ where: dept });
      await db.user.deleteMany({ where: { email: { startsWith: `${tag}.` } } });
      await db.section.deleteMany({ where: { program: dept } });
      await db.program.deleteMany({ where: dept });
      await db.department.deleteMany({ where: { code: { startsWith: tag } } });
    },
  };
}
