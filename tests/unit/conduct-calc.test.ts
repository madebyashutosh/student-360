import { describe, expect, it } from "vitest";
import { can } from "@/lib/permissions";
import type { Actor } from "@/lib/permissions/types";
import { summarize } from "@/modules/conduct/overview";
import { accessFor, type ModuleActions } from "@/modules/conduct/scope";
import { CASE_STATUSES, isDecidedStatus } from "@/modules/conduct/shared";
import { caseCreateSchema, decisionSchema, responseRequestSchema } from "@/modules/conduct/schemas";

const all: ModuleActions = { view: true, create: true, edit: true, approve: true, manage: true };
const viewOnly: ModuleActions = { view: true, create: false, edit: false, approve: false, manage: false };
const resource = { studentId: "s1", departmentId: "d1" };
const row = (extra: Partial<{ status: string; reportedById: string; reviewerId: string | null }> = {}) => ({ status: "UNDER_REVIEW", studentId: "s1", reportedById: "reporter", reviewerId: null, ...extra });
const actor = (roles: Actor["roles"], extra: Partial<Actor> = {}): Actor => ({ userId: "u1", roles, departmentIds: ["d1"], ...extra });

describe("conduct permissions", () => {
  it("gives conduct grants only to administrators and HoD / Dean, scoped to the department", () => {
    expect(can(actor(["HOD_DEAN"]), "conduct:decide", resource)).toBe(true);
    expect(can(actor(["HOD_DEAN"]), "conduct:decide", { studentId: "s1", departmentId: "d2" })).toBe(false);
    for (const role of ["FACULTY", "MENTOR", "EXAMINATION_STAFF", "EVENTS_COORDINATOR", "PLACEMENT_STAFF", "ACADEMIC_COORDINATOR"] as const) {
      for (const p of ["conduct:read", "conduct:review", "conduct:decide", "conduct:statistics"] as const) expect(can(actor([role], { assignedStudentIds: ["s1"] }), p, resource), `${role} ${p}`).toBe(false);
    }
  });

  it("lets faculty only report, and students only respond for themselves", () => {
    expect(can(actor(["FACULTY"]), "conduct:report", resource)).toBe(true);
    expect(can(actor(["FACULTY"]), "conduct:report", { studentId: "s1", departmentId: "d2" })).toBe(false);
    const student = actor(["STUDENT"], { studentId: "s1" });
    expect(can(student, "conduct:respond", { studentId: "s1" })).toBe(true);
    expect(can(student, "conduct:respond", { studentId: "s2" })).toBe(false);
    for (const p of ["conduct:report", "conduct:read", "conduct:review", "conduct:decide"] as const) expect(can(student, p, { studentId: "s1" })).toBe(false);
  });

  it("restricts category and badge configuration to administrators", () => {
    expect(can(actor(["ADMINISTRATOR"]), "recognition:configure")).toBe(true);
    for (const role of ["HOD_DEAN", "FACULTY", "MENTOR", "STUDENT"] as const) expect(can(actor([role]), "recognition:configure")).toBe(false);
  });
});

describe("conduct case access", () => {
  it("gives a department HoD full access, and an administrator everywhere, but not another department", () => {
    expect(accessFor(actor(["HOD_DEAN"]), row(), resource, all).level).toBe("FULL");
    expect(accessFor(actor(["ADMINISTRATOR"]), row(), { studentId: "s1", departmentId: "d9" }, all).level).toBe("FULL");
    expect(accessFor(actor(["HOD_DEAN"], { departmentIds: ["d2"] }), row(), resource, all).level).toBeNull();
  });

  it("gives nothing to unrelated faculty, mentors or students", () => {
    for (const a of [actor(["FACULTY"]), actor(["MENTOR"], { assignedStudentIds: ["s1"] }), actor(["STUDENT"], { studentId: "s1" })]) expect(accessFor(a, row(), resource, all).level).toBeNull();
  });

  it("gives the reporter a read-only view of their own report", () => {
    const access = accessFor(actor(["FACULTY"], { userId: "reporter" }), row({ status: "REPORTED" }), resource, all);
    expect(access.level).toBe("REPORTER");
    expect(access.permissions).toMatchObject({ review: false, decide: false, assign: false, editReport: true, uploadEvidence: true });
    expect(accessFor(actor(["FACULTY"], { userId: "reporter" }), row({ status: "UNDER_REVIEW" }), resource, all).permissions.editReport).toBe(false);
  });

  it("gives an assigned reviewer access to that case only, with review rights only where the module allows", () => {
    const assigned = actor(["FACULTY"], { userId: "rev" });
    expect(accessFor(assigned, row({ reviewerId: "rev" }), resource, viewOnly)).toMatchObject({ level: "FULL", permissions: { review: false, decide: false } });
    expect(accessFor(assigned, row({ reviewerId: "rev" }), resource, all).permissions).toMatchObject({ review: true, decide: false, assign: false });
    expect(accessFor(assigned, row({ reviewerId: "someone-else" }), resource, all).level).toBeNull();
  });

  it("never lets the person who filed the report decide it", () => {
    const hod = actor(["HOD_DEAN"], { userId: "reporter" });
    expect(accessFor(hod, row({ reportedById: "reporter" }), resource, all).permissions.decide).toBe(false);
    expect(accessFor(actor(["HOD_DEAN"]), row({ reportedById: "reporter" }), resource, all).permissions.decide).toBe(true);
  });

  it("makes a closed case read-only for everyone", () => {
    const access = accessFor(actor(["ADMINISTRATOR"]), row({ status: "CLOSED" }), resource, all);
    expect(access.level).toBe("FULL");
    expect(Object.values(access.permissions).every((v) => v === false)).toBe(true);
  });

  it("requires the module's own actions in addition to the grant", () => {
    const hod = actor(["HOD_DEAN"]);
    expect(accessFor(hod, row(), resource, { ...all, view: false }).level).toBeNull();
    expect(accessFor(hod, row(), resource, { ...all, approve: false }).permissions.decide).toBe(false);
    expect(accessFor(hod, row(), resource, { ...all, edit: false }).permissions.review).toBe(false);
  });
});

describe("conduct statistics", () => {
  const r = (status: (typeof CASE_STATUSES)[number], finding: "CONFIRMED" | "NOT_SUBSTANTIATED" | "INCONCLUSIVE" | null = null, categoryName = "Policy", year = 2026) => ({ status, categoryId: categoryName, categoryName, year, finding });

  it("counts reports as reports, and findings only from recorded decisions", () => {
    const s = summarize([r("REPORTED"), r("REPORTED"), r("UNDER_REVIEW"), r("AWAITING_RESPONSE"), r("DECISION_PENDING"), r("CONFIRMED", "CONFIRMED"), r("CLOSED", "CONFIRMED"), r("CLOSED", "NOT_SUBSTANTIATED"), r("INCONCLUSIVE", "INCONCLUSIVE")]);
    expect(s).toMatchObject({ totalReported: 9, awaitingReview: 2, underReview: 3, confirmed: 2, notSubstantiated: 1, inconclusive: 1, closed: 2 });
  });

  it("never reports a finding for a case that has none, whatever its category", () => {
    const s = summarize([r("REPORTED", null, "Examination misconduct"), r("UNDER_REVIEW", null, "Examination misconduct")]);
    expect(s.confirmed).toBe(0);
    expect(s.byCategory).toEqual([{ key: "Examination misconduct", label: "Examination misconduct", count: 2 }]);
  });

  it("handles an empty scope and orders years newest first", () => {
    expect(summarize([]).totalReported).toBe(0);
    expect(summarize([r("REPORTED", null, "A", 2024), r("REPORTED", null, "A", 2026)]).byYear.map((y) => y.key)).toEqual(["2026", "2024"]);
  });
});

describe("conduct workflow constants and schemas", () => {
  it("treats only the three decided statuses as findings", () => {
    expect(CASE_STATUSES.filter(isDecidedStatus)).toEqual(["CONFIRMED", "NOT_SUBSTANTIATED", "INCONCLUSIVE"]);
    expect(isDecidedStatus("REPORTED")).toBe(false);
    expect(isDecidedStatus("CLOSED")).toBe(false);
  });

  it("rejects future incident dates, thin descriptions and past deadlines", () => {
    const base = { studentId: "s", categoryId: "0b8e0f40-2d51-4cf4-9d0a-6a0f1d6d6a11", title: "t", description: "long enough description", incidentDate: "2020-01-01" };
    expect(caseCreateSchema.safeParse(base).success).toBe(true);
    expect(caseCreateSchema.safeParse({ ...base, incidentDate: "2999-01-01" }).success).toBe(false);
    expect(caseCreateSchema.safeParse({ ...base, description: "short" }).success).toBe(false);
    expect(responseRequestSchema.safeParse({ sharedSummary: "A neutral summary.", deadline: "2000-01-01" }).success).toBe(false);
    expect(responseRequestSchema.safeParse({ sharedSummary: "A neutral summary." }).success).toBe(true);
  });

  it("requires a rationale for every decision and accepts only the three findings", () => {
    expect(decisionSchema.safeParse({ finding: "CONFIRMED", rationale: "short" }).success).toBe(false);
    expect(decisionSchema.safeParse({ finding: "GUILTY", rationale: "A sufficient rationale." }).success).toBe(false);
    expect(decisionSchema.safeParse({ finding: "INCONCLUSIVE", rationale: "A sufficient rationale." }).success).toBe(true);
  });
});
