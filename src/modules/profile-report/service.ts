import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { STANDING_LABELS, getStudentAcademicRecord } from "@/modules/academics";
import { canAccessModule } from "@/modules/access";
import { ELIGIBILITY_LABELS, getStudentAttendance } from "@/modules/attendance";
import { recordAudit } from "@/modules/audit";
import { guard } from "@/modules/dashboard";
import {
  ACHIEVEMENT_CATEGORY_LABELS,
  ACHIEVEMENT_LEVEL_LABELS,
  EVENT_CATEGORY_LABELS,
  PARTICIPATION_ROLE_LABELS,
  getStudentEvents,
} from "@/modules/events";
import { PLACEMENT_STATUS_LABELS, getStudentPlacements } from "@/modules/placements";
import { getStudentRecognition } from "@/modules/recognition";
import { ACADEMIC_STATUS_LABELS, getStudentProfile } from "@/modules/students";
import { getPhotoJpeg } from "@/modules/users";
import type { ProfileReportData, ReportEntry } from "./types";

const OPEN_STATES = ["PENDING_VERIFICATION", "UNDER_REVIEW"] as const;

/**
 * Collects the profile report through the modules that own the data, each applying its own authorization and scope.
 * Anything the viewer may not see is left out (the PDF hides that section). Never read here: mentoring notes, conduct,
 * guardian contacts, package details, internal review remarks, or unpublished results.
 */
export async function getProfileReport(actor: Actor, studentId: string): Promise<ProfileReportData> {
  // Throws FORBIDDEN / NOT_FOUND for anyone who may not open this student's profile.
  const profile = await getStudentProfile(actor, studentId, { auditContactViews: false });
  const modules = new Map(
    await Promise.all(
      (["academics", "attendance", "events", "recognition-conduct", "placements"] as const).map(async (key) => [key, await canAccessModule(actor, key, "VIEW")] as const),
    ),
  );
  const allowed = (key: string) => modules.get(key as never) === true;

  const [photo, academic, attendance, events, recognition, placements] = await Promise.all([
    getPhotoJpeg(actor, studentId),
    allowed("academics") ? guard(() => getStudentAcademicRecord(actor, studentId)) : null,
    allowed("attendance") ? guard(() => getStudentAttendance(actor, studentId)) : null,
    allowed("events") ? guard(() => getStudentEvents(actor, studentId)) : null,
    allowed("recognition-conduct") ? guard(() => getStudentRecognition(actor, studentId)) : null,
    allowed("placements") ? guard(() => getStudentPlacements(actor, studentId)) : null,
  ]);

  const semesters = academic?.semesters ?? [];
  const academics: ProfileReportData["academics"] =
    academic && (semesters.length > 0 || academic.overview.cgpa !== null)
      ? {
          cgpa: academic.overview.cgpa,
          latestSgpa: academic.overview.latestSgpa,
          activeBacklogs: academic.overview.activeBacklogs,
          standing: STANDING_LABELS[academic.overview.standing] ?? null,
          semestersCompleted: academic.overview.semestersCompleted,
          semesters: semesters
            .filter((s) => s.results.length > 0)
            .map((s) => ({
              semester: s.semester,
              academicYear: s.academicYear,
              sgpa: s.sgpa,
              credits: s.credits,
              creditsEarned: s.creditsEarned,
              backlogs: s.backlogs,
              subjects: s.results.map((r) => ({
                code: r.subjectCode,
                name: r.subjectName,
                credits: r.credits,
                marks: `${r.marksObtained} / ${r.maxMarks}`,
                grade: r.grade,
                attempt: r.attemptNumber,
              })),
            })),
        }
      : null;

  let attendanceSummary: ProfileReportData["attendance"] = null;
  if (attendance) {
    const withClasses = attendance.semesters.filter((s) => s.conducted > 0);
    if (withClasses.length > 0) {
      const attended = withClasses.reduce((n, s) => n + s.attended, 0);
      const conducted = withClasses.reduce((n, s) => n + s.conducted, 0);
      const latest = withClasses.reduce((a, b) => (b.semester > a.semester ? b : a));
      attendanceSummary = {
        overallPercent: conducted > 0 ? Math.round((attended / conducted) * 1000) / 10 : null,
        attended,
        conducted,
        semester: latest.semester,
        semesterPercent: latest.percent,
        threshold: latest.threshold,
        eligibility: ELIGIBILITY_LABELS[latest.status],
        subjects: latest.subjects
          .filter((s) => s.conducted > 0)
          .map((s) => ({ code: s.subjectCode, name: s.subjectName, attended: s.attended, conducted: s.conducted, percent: s.percent, eligibility: ELIGIBILITY_LABELS[s.status] })),
      };
    }
  }

  let achievements: ProfileReportData["achievements"] = null;
  let participation: ReportEntry[] | null = null;
  if (events) {
    const entry = (a: (typeof events.achievements)[number]): ReportEntry => ({
      title: a.title,
      detail: [ACHIEVEMENT_CATEGORY_LABELS[a.category], ACHIEVEMENT_LEVEL_LABELS[a.level], ...(a.position ? [a.position] : []), ...(a.eventName ? [a.eventName] : [])],
      date: a.achievementDate,
      verified: a.status === "APPROVED",
    });
    const verified = events.achievements.filter((a) => a.status === "APPROVED").map(entry);
    // Unverified records are shown (and labelled) only to viewers who may see them; correction and rejected ones are never printed.
    // The service lists approved records by default; viewers who may see unverified ones ask for each open state explicitly.
    const open = events.seesUnverified
      ? (await Promise.all(OPEN_STATES.map((status) => guard(() => getStudentEvents(actor, studentId, { status }))))).flatMap((v) => v?.achievements ?? [])
      : [];
    const pending = open.filter((a) => (OPEN_STATES as readonly string[]).includes(a.status)).map(entry);
    if (verified.length || pending.length) achievements = { verified, pending };
    const parts = events.participations
      .filter((p) => p.verificationStatus === "APPROVED")
      .map((p): ReportEntry => ({
        title: p.event.name,
        detail: [EVENT_CATEGORY_LABELS[p.event.category], PARTICIPATION_ROLE_LABELS[p.role], ...(p.result ? [p.result] : p.position ? [p.position] : [])],
        date: p.participationDate,
        verified: true,
      }));
    if (parts.length) participation = parts;
  }

  const recognitions = recognition?.records
    .filter((r) => r.status === "ACTIVE")
    .map((r): ReportEntry => ({
      title: r.title,
      detail: [r.category.name, ...(r.badge ? [`Badge: ${r.badge.name}`] : []), ...(r.issuingAuthority ? [r.issuingAuthority] : r.issuingDepartment ? [r.issuingDepartment.name] : [])],
      date: r.recognitionDate,
      verified: true,
    }));

  // Package details are deliberately never printed; only verified, non-withdrawn outcomes.
  const placementRows = placements?.records
    .filter((p) => p.verificationStatus === "VERIFIED" && p.status !== "DECLINED" && p.status !== "WITHDRAWN")
    .map((p): ReportEntry => ({
      title: `${p.companyName} · ${p.designation}`,
      detail: [PLACEMENT_STATUS_LABELS[p.status], `Offer year ${p.offerYear}`, ...(p.joiningYear ? [`Joining ${p.joiningYear}`] : [])],
      date: null,
      verified: true,
    }));

  const report: ProfileReportData = {
    generatedAt: new Date(),
    generatedBy: actor.name?.trim() || actor.email || "Student 360",
    student: {
      name: profile.name,
      institutionalId: profile.institutionalId,
      admissionNumber: profile.admissionNumber,
      email: profile.email,
      school: profile.school?.name ?? null,
      department: profile.department?.name ?? null,
      program: profile.program?.name ?? null,
      batch: `${profile.admissionYear}${profile.expectedGraduationYear ? `–${profile.expectedGraduationYear}` : ""}`,
      division: profile.section,
      semester: profile.semester,
      academicStatus: ACADEMIC_STATUS_LABELS[profile.academicStatus],
      admissionDate: profile.admissionDate,
      expectedGraduationYear: profile.expectedGraduationYear,
    },
    photo,
    academics,
    attendance: attendanceSummary,
    achievements,
    participation,
    recognition: recognitions?.length ? recognitions : null,
    placements: placementRows?.length ? placementRows : null,
  };

  await prisma.$transaction((tx) =>
    recordAudit(tx, {
      actor: { id: actor.userId, label: actor.email },
      action: "STUDENT_PROFILE_EXPORTED",
      targetType: "STUDENT",
      targetId: studentId,
      targetLabel: profile.email,
      summary: `Downloaded the profile PDF of ${profile.email}`,
    }),
  );
  return report;
}

export function reportFileName(name: string, institutionalId: string | null): string {
  const base = `${institutionalId ?? name}`.normalize("NFKD").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (!base) throw AppError.validation("Cannot name the file");
  return `Student-Profile-${base}.pdf`;
}
