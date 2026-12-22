import { beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import type { Role } from "@/modules/access";
import { getDashboard, getNotifications, type DashboardData } from "@/modules/dashboard";

// Role dashboards against the seeded demo environment (`npm run db:seed:demo`). Skipped when it is absent: these tests
// check scoping on realistic multi-department data rather than on a fixture.
const DOMAIN = "demo.student360.example";
const configured = !!process.env.DATABASE_URL && !!process.env.STORAGE_ENDPOINT;

async function actorFor(local: string): Promise<Actor | null> {
  const user = await prisma.user.findUnique({
    where: { email: `${local}@${DOMAIN}` },
    select: { id: true, name: true, email: true, profile: { select: { departmentId: true } }, roles: { select: { role: true } } },
  });
  if (!user) return null;
  return { userId: user.id, name: user.name, email: user.email, roles: user.roles.map((r) => r.role), departmentIds: user.profile?.departmentId ? [user.profile.departmentId] : [] };
}

const WHO: [string, Role][] = [
  ["admin", "ADMINISTRATOR"],
  ["faculty1.cse", "FACULTY"],
  ["aarav.sharma", "STUDENT"],
  ["mentor1.cse", "MENTOR"],
  ["exam.cse", "EXAMINATION_STAFF"],
  ["events1", "EVENTS_COORDINATOR"],
  ["placement1", "PLACEMENT_STAFF"],
  ["hod.cse", "HOD_DEAN"],
];

const text = (d: DashboardData) => JSON.stringify(d);
const uuids = (s: string, prefix: string) => [...s.matchAll(new RegExp(`${prefix}([0-9a-f-]{36})`, "g"))].map((m) => m[1]!);

describe.skipIf(!configured)("role dashboards (demo data)", () => {
  const actors = new Map<string, Actor>();
  const dashboards = new Map<string, DashboardData>();
  let ready = false;

  beforeAll(async () => {
    for (const [who, role] of WHO) {
      const actor = await actorFor(who);
      if (!actor) return;
      actors.set(who, actor);
      dashboards.set(who, await getDashboard(actor, role));
    }
    ready = true;
  }, 120_000);

  const dash = (who: string) => {
    const d = dashboards.get(who);
    if (!d) throw new Error(`${who} missing`);
    return d;
  };

  it("composes a header, metrics, an Action Centre without duplicates, and widgets for every role", ({ skip }) => {
    if (!ready) skip();
    for (const [who, role] of WHO) {
      const d = dash(who);
      expect(d.role).toBe(role);
      expect(d.name.length).toBeGreaterThan(0);
      expect(d.metrics.length).toBeGreaterThanOrEqual(3);
      expect(d.metrics.length).toBeLessThanOrEqual(5);
      expect(d.widgets.length).toBeGreaterThan(0);
      for (const m of d.metrics) expect(m.href.startsWith("/")).toBe(true);
      const keys = d.actions.map((a) => a.key);
      expect(new Set(keys).size, `${who} action keys`).toBe(keys.length);
      for (const a of d.actions) expect(a.count).toBeGreaterThan(0);
    }
  });

  it("refuses a role the user does not hold", async ({ skip }) => {
    if (!ready) skip();
    await expect(getDashboard(actors.get("faculty1.cse")!, "ADMINISTRATOR")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(getDashboard(actors.get("aarav.sharma")!, "FACULTY")).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("teacher: only their own classes, sections and name", async ({ skip }) => {
    if (!ready) skip();
    const teacher = actors.get("faculty1.cse")!;
    const json = text(dash("faculty1.cse"));
    const lectureIds = uuids(json, "/attendance/take/");
    expect(lectureIds.length).toBeGreaterThan(0);
    const foreign = await prisma.lectureSession.count({ where: { id: { in: lectureIds }, NOT: { facultyId: teacher.userId } } });
    expect(foreign).toBe(0);
    const colleagues = await prisma.user.findMany({ where: { roles: { some: { role: "FACULTY" } }, NOT: { id: teacher.userId } }, select: { name: true } });
    for (const c of colleagues) expect(json, `leaks ${c.name}`).not.toContain(c.name);
  });

  it("mentor: only students currently assigned to them", async ({ skip }) => {
    if (!ready) skip();
    const mentor = actors.get("mentor1.cse")!;
    const mentees = await prisma.mentorAssignment.findMany({ where: { mentorId: mentor.userId, activeStudentId: { not: null } }, select: { studentId: true } });
    const allowed = new Set(mentees.map((m) => m.studentId));
    const json = text(dash("mentor1.cse"));
    const ids = [...uuids(json, "/students/"), ...uuids(json, "/attendance/students/")];
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) expect(allowed.has(id), `student ${id} is not a mentee`).toBe(true);
  });

  it("student: only their own record, and nothing from conduct", async ({ skip }) => {
    if (!ready) skip();
    const self = actors.get("aarav.sharma")!;
    const json = text(dash("aarav.sharma"));
    for (const id of [...uuids(json, "/students/"), ...uuids(json, "/attendance/students/")]) expect(id).toBe(self.userId);
    expect(json.toLowerCase()).not.toContain("/conduct");
    const others = await prisma.user.findMany({ where: { studentProfile: { isNot: null }, NOT: { id: self.userId } }, select: { name: true }, take: 400 });
    for (const o of others) expect(json, `leaks ${o.name}`).not.toContain(`"${o.name}"`);
  });

  it("HoD and examination staff of Computer Science see no other department's students", async ({ skip }) => {
    if (!ready) skip();
    const cse = await prisma.department.findFirst({ where: { code: "DEMO-CSE" }, select: { id: true } });
    expect(cse).toBeTruthy();
    const inCse = new Set((await prisma.user.findMany({ where: { profile: { departmentId: cse!.id }, studentProfile: { isNot: null } }, select: { name: true } })).map((u) => u.name));
    const outside = (await prisma.user.findMany({ where: { studentProfile: { isNot: null }, NOT: { profile: { departmentId: cse!.id } } }, select: { name: true } })).map((u) => u.name).filter((n) => !inCse.has(n));
    expect(outside.length).toBeGreaterThan(20);
    for (const who of ["hod.cse", "exam.cse"]) {
      const json = text(dash(who));
      for (const name of outside) expect(json, `${who} leaks ${name}`).not.toContain(name);
    }
  });

  it("administrator sees the whole institution, wider than a department head", ({ skip }) => {
    if (!ready) skip();
    const strength = (who: string) => Number(dash(who).metrics[0]?.value.replace(/\D/g, "") ?? 0);
    expect(strength("admin")).toBeGreaterThan(strength("hod.cse"));
  });

  it("the notification list is the primary role's Action Centre", async ({ skip }) => {
    if (!ready) skip();
    const result = await getNotifications(actors.get("hod.cse")!);
    expect(result.role).toBe("HOD_DEAN");
    expect(result.items.map((i) => i.key)).toEqual(dash("hod.cse").actions.map((a) => a.key));
  });
});
