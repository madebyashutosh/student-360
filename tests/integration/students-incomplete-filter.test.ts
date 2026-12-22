import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { getDashboard } from "@/modules/dashboard";
import { getStudentSummary, listStudents, studentListQuerySchema } from "@/modules/students";

// The dashboard's "incomplete profiles" count and the student list filter must use one definition and one scope.
const configured = !!process.env.DATABASE_URL && !!process.env.STORAGE_ENDPOINT;

async function actorFor(local: string): Promise<Actor | null> {
  const u = await prisma.user.findUnique({
    where: { email: `${local}@demo.student360.example` },
    select: { id: true, name: true, email: true, profile: { select: { departmentId: true } }, roles: { select: { role: true } } },
  });
  return u ? { userId: u.id, name: u.name, email: u.email, roles: u.roles.map((r) => r.role), departmentIds: u.profile?.departmentId ? [u.profile.departmentId] : [] } : null;
}

describe("incomplete-profile query parameter", () => {
  it("accepts only 1 and ignores anything else", () => {
    expect(studentListQuerySchema.parse({ incomplete: "1" }).incomplete).toBe("1");
    expect(studentListQuerySchema.parse({ incomplete: "yes" }).incomplete).toBeUndefined();
    expect(studentListQuerySchema.parse({}).incomplete).toBeUndefined();
  });
});

describe.skipIf(!configured)("incomplete profiles: dashboard count vs list (demo data)", () => {
  for (const [who, role] of [["admin", "ADMINISTRATOR"], ["hod.cse", "HOD_DEAN"]] as const) {
    it(`${who}: the filtered list has exactly as many students as the count`, async ({ skip }) => {
      const actor = await actorFor(who);
      if (!actor) skip();
      const summary = await getStudentSummary(actor!);
      const filtered = await listStudents(actor!, studentListQuerySchema.parse({ incomplete: "1", size: "100" }));
      const all = await listStudents(actor!, studentListQuerySchema.parse({}));
      expect(summary.incomplete).toBeGreaterThan(0);
      expect(filtered.total).toBe(summary.incomplete);
      expect(filtered.total).toBeLessThan(all.total);

      // The dashboard links straight to that filtered list.
      const dash = await getDashboard(actor!, role);
      const links = [...dash.actions.filter((a) => a.key === "incomplete-profiles").map((a) => a.href), ...(dash.notices ?? []).filter((n) => n.text.includes("incomplete")).map((n) => n.href)];
      expect(links.length).toBeGreaterThan(0);
      for (const href of links) expect(href).toBe("/students?incomplete=1");
    });
  }

  it("composes with other filters and stays inside the actor's scope", async ({ skip }) => {
    const hod = await actorFor("hod.cse");
    const admin = await actorFor("admin");
    if (!hod || !admin) skip();
    const hodList = await listStudents(hod!, studentListQuerySchema.parse({ incomplete: "1" }));
    const adminList = await listStudents(admin!, studentListQuerySchema.parse({ incomplete: "1" }));
    expect(hodList.total).toBeLessThanOrEqual(adminList.total);
    const searched = await listStudents(admin!, studentListQuerySchema.parse({ incomplete: "1", q: "zzzz-no-such-student" }));
    expect(searched.total).toBe(0);
  });
});
