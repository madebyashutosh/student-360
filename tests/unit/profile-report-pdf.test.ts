import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { clean, renderProfilePdf } from "@/modules/profile-report/pdf";
import type { ProfileReportData, ReportEntry } from "@/modules/profile-report/types";

const base = (over: Partial<ProfileReportData> = {}): ProfileReportData => ({
  generatedAt: new Date("2026-12-22T10:00:00Z"),
  generatedBy: "Test Admin",
  student: {
    name: "Test Student",
    institutionalId: "DS23-TEST-A01",
    admissionNumber: "ADM2023",
    email: "test@example.edu",
    school: null,
    department: "Computer Science",
    program: "B.Tech",
    batch: "2023–2027",
    division: "A",
    semester: 3,
    academicStatus: "Active",
    admissionDate: null,
    expectedGraduationYear: 2027,
  },
  photo: null,
  academics: null,
  attendance: null,
  achievements: null,
  participation: null,
  recognition: null,
  placements: null,
  ...over,
});

const entry = (i: number, over: Partial<ReportEntry> = {}): ReportEntry => ({
  title: `Achievement number ${i} with a reasonably long descriptive title that needs to wrap across more than one line`,
  detail: ["Technical competition", "National", "First place", "An organiser with a rather long name that also wraps"],
  date: new Date("2026-03-01T00:00:00Z"),
  verified: i % 3 !== 0,
  ...over,
});

async function pages(bytes: Uint8Array) {
  return (await PDFDocument.load(bytes)).getPageCount();
}

describe("profile PDF renderer", () => {
  it("produces a real A4 PDF, and one page when only the basics are known", async () => {
    const bytes = await renderProfilePdf(base());
    expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe("%PDF-");
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    const { width, height } = doc.getPage(0).getSize();
    expect(Math.round(width)).toBe(595);
    expect(Math.round(height)).toBe(842);
  });

  it("paginates an extensive history without throwing, and copes with awkward text", async () => {
    const semesters = Array.from({ length: 8 }, (_, s) => ({
      semester: s + 1,
      academicYear: `20${23 + Math.floor(s / 2)}-${24 + Math.floor(s / 2)}`,
      sgpa: 8.1,
      credits: 24,
      creditsEarned: 24,
      backlogs: s === 3 ? 1 : 0,
      subjects: Array.from({ length: 10 }, (_, i) => ({ code: `CS${s}${i}`, name: `Subject ${i} with a long name that wraps in the subject column of the report card`, credits: 4, marks: "88 / 100", grade: "A", attempt: i === 2 ? 2 : 1 })),
    }));
    const bytes = await renderProfilePdf(
      base({
        student: { ...base().student, name: "Venkata Subrahmanyam Lakshminarasimha Raghavendra Sivasankaranarayanan Iyer Ramanathan", email: "a-really-long-institutional-email-address-for-a-very-long-name@demo.student360.example" },
        academics: { cgpa: 8.12, latestSgpa: 8.4, activeBacklogs: 1, standing: "Backlogs pending", semestersCompleted: 8, semesters },
        attendance: { overallPercent: 81.2, attended: 400, conducted: 492, semester: 8, semesterPercent: 79, threshold: 75, eligibility: "Eligible", subjects: Array.from({ length: 30 }, (_, i) => ({ code: `S${i}`, name: `Subject ${i}`, attended: 8, conducted: 10, percent: 80, eligibility: "Eligible" })) },
        achievements: { verified: Array.from({ length: 60 }, (_, i) => entry(i + 1)), pending: Array.from({ length: 5 }, (_, i) => entry(i + 100, { verified: false })) },
        participation: Array.from({ length: 20 }, (_, i) => entry(i + 200)),
        recognition: [entry(300, { title: "Supercalifragilisticexpialidocious".repeat(8) })],
        placements: [entry(400, { date: null })],
      }),
    );
    expect(await pages(bytes)).toBeGreaterThan(8);
  });

  it("replaces characters the built-in fonts cannot print instead of failing", async () => {
    expect(clean("राहुल Rahul → ✓")).toBe("????? Rahul -> ?");
    const bytes = await renderProfilePdf(base({ student: { ...base().student, name: "राहुल शर्मा" } }));
    expect(await pages(bytes)).toBe(1);
  });
});
