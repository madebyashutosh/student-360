import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { getProfileReport, renderProfilePdf } from "@/modules/profile-report";

// Permission-aware profile PDF data, on the seeded demo environment (skipped when it is absent).
const D = "demo.student360.example";
const configured = !!process.env.DATABASE_URL && !!process.env.STORAGE_ENDPOINT;

async function who(local: string): Promise<{ actor: Actor; id: string } | null> {
  const u = await prisma.user.findUnique({
    where: { email: `${local}@${D}` },
    select: { id: true, name: true, email: true, profile: { select: { departmentId: true } }, roles: { select: { role: true } } },
  });
  if (!u) return null;
  return { id: u.id, actor: { userId: u.id, name: u.name, email: u.email, roles: u.roles.map((r) => r.role), departmentIds: u.profile?.departmentId ? [u.profile.departmentId] : [] } };
}

describe.skipIf(!configured)("profile PDF data (demo data)", () => {
  it("administrator: full report, verified records only marked verified, no pending leakage to students", async ({ skip }) => {
    const [admin, aarav, meera] = await Promise.all([who("admin"), who("aarav.sharma"), who("meera.iyer")]);
    if (!admin || !aarav || !meera) skip();
    const r = await getProfileReport(admin!.actor, aarav!.id);
    expect(r.student.name).toBe("Aarav Sharma");
    expect(r.academics?.semesters.length).toBeGreaterThan(0);
    expect(r.academics?.cgpa).toBeGreaterThan(0);
    expect(r.attendance?.overallPercent).not.toBeNull();
    expect(r.achievements?.verified.every((e) => e.verified)).toBe(true);
    const bytes = await renderProfilePdf(r);
    expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe("%PDF-");

    // Meera has records in every state: staff see the open ones labelled unverified; rejected / correction never print.
    const m = await getProfileReport(admin!.actor, meera!.id);
    expect(m.achievements?.pending.map((e) => e.title)).toEqual(["AWS Certified Cloud Practitioner"]);
    expect(m.achievements?.pending.every((e) => !e.verified)).toBe(true);
    const text = JSON.stringify(m);
    expect(text).not.toContain("Open-source contribution recognition");
    expect(text).not.toContain("Paper presentation at state-level symposium");
    // The student's own copy contains verified records only.
    const own = await getProfileReport(meera!.actor, meera!.id);
    expect(own.achievements?.pending ?? []).toEqual([]);
  });

  it("never carries guardian contacts, mentoring or conduct content", async ({ skip }) => {
    const [admin, aarav] = await Promise.all([who("admin"), who("aarav.sharma")]);
    if (!admin || !aarav) skip();
    const contacts = await prisma.guardianContact.findMany({ where: { studentUserId: aarav!.id }, select: { phone: true, name: true } });
    const json = JSON.stringify(await getProfileReport(admin!.actor, aarav!.id));
    expect(contacts.length).toBeGreaterThan(0);
    for (const c of contacts) {
      expect(json).not.toContain(c.phone);
      expect(json).not.toContain(c.name);
    }
    expect(json.toLowerCase()).not.toMatch(/\b(conduct|confidential|mentoring|ctc|lpa)\b/);
  });

  it("refuses people who may not open the profile", async ({ skip }) => {
    const [aarav, kabir, hodEce, events] = await Promise.all([who("aarav.sharma"), who("kabir.rathore"), who("hod.ece"), who("events1")]);
    if (!aarav || !kabir || !hodEce || !events) skip();
    await expect(getProfileReport(aarav!.actor, kabir!.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(getProfileReport(hodEce!.actor, aarav!.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(getProfileReport(events!.actor, aarav!.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("hides sections the viewer's role cannot see instead of printing placeholders", async ({ skip }) => {
    const [placement, aarav, hod] = await Promise.all([who("placement1"), who("aarav.sharma"), who("hod.cse")]);
    if (!placement || !aarav || !hod) skip();
    const p = await getProfileReport(placement!.actor, aarav!.id);
    expect(p.placements?.length).toBeGreaterThan(0);
    expect(p.academics).toBeNull();
    expect(p.attendance).toBeNull();
    expect(p.achievements).toBeNull();
    const h = await getProfileReport(hod!.actor, aarav!.id);
    expect(h.academics).not.toBeNull();
  });

  it("a new student with no results or achievements yields a report with only what exists", async ({ skip }) => {
    const [admin, zoya] = await Promise.all([who("admin"), who("zoya.chatterjee")]);
    if (!admin || !zoya) skip();
    const r = await getProfileReport(admin!.actor, zoya!.id);
    expect(r.academics).toBeNull();
    expect(r.achievements).toBeNull();
    expect(r.recognition).toBeNull();
    expect(r.placements).toBeNull();
    expect(r.attendance).not.toBeNull();
  });

  it("records who downloaded whose profile", async ({ skip }) => {
    const [admin, aarav] = await Promise.all([who("admin"), who("aarav.sharma")]);
    if (!admin || !aarav) skip();
    const before = await prisma.auditLog.count({ where: { action: "STUDENT_PROFILE_EXPORTED", targetId: aarav!.id } });
    await getProfileReport(admin!.actor, aarav!.id);
    const after = await prisma.auditLog.count({ where: { action: "STUDENT_PROFILE_EXPORTED", targetId: aarav!.id } });
    expect(after).toBe(before + 1);
  });
});
