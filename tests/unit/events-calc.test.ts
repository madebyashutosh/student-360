import { describe, expect, it } from "vitest";
import { can } from "@/lib/permissions";
import { displayFileName, matchesSignature } from "@/modules/events/documents";
import { achievementSubmitSchema, eventInputSchema } from "@/modules/events/schemas";
import { academicYearOf, academicYearRange, afterEdit, decide, eventStatus, isOwnRecord, recentAcademicYears } from "@/modules/events/shared";

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

describe("verification transitions", () => {
  it("decides only records waiting for review", () => {
    expect(decide("PENDING_VERIFICATION", "APPROVE")).toEqual({ to: "APPROVED", action: "APPROVED" });
    expect(decide("UNDER_REVIEW", "REJECT")).toEqual({ to: "REJECTED", action: "REJECTED" });
    expect(decide("UNDER_REVIEW", "REQUEST_CORRECTION")?.to).toBe("CORRECTION_REQUESTED");
    expect(decide("PENDING_VERIFICATION", "START_REVIEW")?.to).toBe("UNDER_REVIEW");
    for (const closed of ["APPROVED", "REJECTED", "CORRECTION_REQUESTED"] as const) {
      expect(decide(closed, "APPROVE")).toBeNull();
      expect(decide(closed, "REJECT")).toBeNull();
    }
    expect(decide("UNDER_REVIEW", "START_REVIEW")).toBeNull();
  });

  it("never lets an edit leave an approved record approved", () => {
    expect(afterEdit("APPROVED")).toEqual({ to: "PENDING_VERIFICATION", action: "REOPENED" });
    expect(afterEdit("CORRECTION_REQUESTED")).toEqual({ to: "PENDING_VERIFICATION", action: "RESUBMITTED" });
    expect(afterEdit("PENDING_VERIFICATION")?.action).toBe("EDITED");
    expect(afterEdit("UNDER_REVIEW")).toBeNull();
    expect(afterEdit("REJECTED")).toBeNull();
  });

  it("treats the creator and the last editor as the record's own authors", () => {
    expect(isOwnRecord("u1", { createdById: "u1", updatedById: null })).toBe(true);
    expect(isOwnRecord("u2", { createdById: "u1", updatedById: "u2" })).toBe(true);
    expect(isOwnRecord("u3", { createdById: "u1", updatedById: "u2" })).toBe(false);
  });
});

describe("event status and academic years", () => {
  const today = d("2026-03-10");
  it("derives status from the dates, cancellation winning", () => {
    expect(eventStatus({ startDate: d("2026-03-11"), endDate: d("2026-03-12"), cancelledAt: null }, today)).toBe("UPCOMING");
    expect(eventStatus({ startDate: d("2026-03-10"), endDate: d("2026-03-10"), cancelledAt: null }, today)).toBe("ONGOING");
    expect(eventStatus({ startDate: d("2026-03-01"), endDate: d("2026-03-09"), cancelledAt: null }, today)).toBe("COMPLETED");
    expect(eventStatus({ startDate: d("2026-03-11"), endDate: d("2026-03-12"), cancelledAt: new Date() }, today)).toBe("CANCELLED");
  });

  it("runs academic years from July to June", () => {
    expect(academicYearOf(d("2025-06-30"))).toBe("2024-25");
    expect(academicYearOf(d("2025-07-01"))).toBe("2025-26");
    expect(academicYearOf(d("2099-12-31"))).toBe("2099-00");
    expect(academicYearRange("2025-26")).toEqual({ gte: d("2025-07-01"), lt: d("2026-07-01") });
    expect(academicYearRange("2025-27")).toBeNull();
    expect(recentAcademicYears(3, d("2026-03-10"))).toEqual(["2025-26", "2024-25", "2023-24"]);
  });
});

describe("uploads", () => {
  it("checks the file signature against the declared type", () => {
    expect(matchesSignature("application/pdf", Buffer.from("%PDF-1.7"))).toBe(true);
    expect(matchesSignature("application/pdf", Buffer.from("MZ\x90\x00"))).toBe(false);
    expect(matchesSignature("image/png", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe(true);
    expect(matchesSignature("image/jpeg", Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe(true);
    expect(matchesSignature("image/svg+xml", Buffer.from("<svg>"))).toBe(false);
  });

  it("reduces a client file name to a safe display name", () => {
    expect(displayFileName("..\\..\\etc/passwd<script>.pdf")).toBe("passwdscript.pdf");
    expect(displayFileName("   ")).toBe("document");
    expect(displayFileName("a".repeat(300)).length).toBe(120);
  });
});

describe("input schemas", () => {
  const base = { title: "T", category: "OTHER", achievementDate: "2025-01-01", level: "STATE" };
  it("accepts only web links", () => {
    expect(achievementSubmitSchema.safeParse({ ...base, links: ["https://example.org/x"] }).success).toBe(true);
    expect(achievementSubmitSchema.safeParse({ ...base, links: ["javascript:alert(1)"] }).success).toBe(false);
    expect(achievementSubmitSchema.safeParse({ ...base, links: ["data:text/html,x"] }).success).toBe(false);
  });
  it("rejects future dates and team members on individual achievements", () => {
    expect(achievementSubmitSchema.safeParse({ ...base, achievementDate: "2999-01-01" }).success).toBe(false);
    expect(achievementSubmitSchema.safeParse({ ...base, teamMembers: ["A"] }).success).toBe(false);
    expect(achievementSubmitSchema.safeParse({ ...base, isTeam: true, teamMembers: ["A", "A", "B"] }).data?.teamMembers).toEqual(["A", "B"]);
  });
  it("requires a valid date range for events", () => {
    const ev = { name: "E", category: "CLUB", organizer: "O", startDate: "2025-01-02", endDate: "2025-01-01" };
    expect(eventInputSchema.safeParse(ev).success).toBe(false);
  });
});

describe("role grants", () => {
  const student = { userId: "s", roles: ["STUDENT" as const], studentId: "s" };
  it("gives students submit rights over themselves only, and no verify or write grant", () => {
    expect(can(student, "achievement:submit", { studentId: "s" })).toBe(true);
    expect(can(student, "achievement:submit", { studentId: "x" })).toBe(false);
    expect(can(student, "achievement:verify", { studentId: "s" })).toBe(false);
    expect(can(student, "achievement:write", { studentId: "s" })).toBe(false);
    expect(can(student, "event:manage")).toBe(false);
  });
  it("keeps mentors read-only and event management to administrators and coordinators", () => {
    const mentor = { userId: "m", roles: ["MENTOR" as const], assignedStudentIds: ["s"] };
    expect(can(mentor, "achievement:read", { studentId: "s" })).toBe(true);
    expect(can(mentor, "achievement:verify", { studentId: "s" })).toBe(false);
    expect(can({ userId: "f", roles: ["FACULTY"] }, "event:manage")).toBe(false);
    expect(can({ userId: "c", roles: ["EVENTS_COORDINATOR"] }, "event:manage")).toBe(true);
    const hod = { userId: "h", roles: ["HOD_DEAN" as const], departmentIds: ["d"] };
    expect(can(hod, "achievement:verify", { departmentId: "d" })).toBe(true);
    expect(can(hod, "achievement:verify", { departmentId: "e" })).toBe(false);
  });
});
