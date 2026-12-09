/**
 * Contextual help links: one place that maps a screen or workflow to the article (and section) that explains it.
 * Kept free of imports so client components can use it; tests verify every target exists.
 */
export const HELP_LINKS = {
  structureOverview: { href: "/help/guides/structure-overview", label: "Structure guide" },
  structureSchools: { href: "/help/guides/structure-schools-departments", label: "Schools and departments guide" },
  structureBatches: { href: "/help/guides/structure-batches", label: "Batch management guide" },
  structureDivisions: { href: "/help/guides/structure-divisions", label: "Division management guide" },
  structureSemesters: { href: "/help/guides/structure-semesters", label: "Semester management guide" },
  structureSafeguards: { href: "/help/guides/structure-safeguards#deactivate-instead-of-delete", label: "Why entries are deactivated" },
  structureAssignment: { href: "/help/guides/structure-integration#adding-and-editing-students", label: "Structure and assignment guidance" },
  structureImport: { href: "/help/guides/structure-integration#student-imports", label: "Structure rules for imports" },
  academicsOverview: { href: "/help/guides/academics-overview", label: "Academic Records overview" },
  academicsStudentRecord: { href: "/help/guides/academics-overview#a-student-s-academic-record", label: "Academic record guide" },
  academicsSubjects: { href: "/help/guides/academics-subjects", label: "Subject configuration guide" },
  academicsAllocation: { href: "/help/guides/academics-subjects#allocate-subjects-to-students", label: "Subject allocation guide" },
  academicsGrading: { href: "/help/guides/academics-grading", label: "Grading schemes guide" },
  academicsExaminations: { href: "/help/guides/academics-examinations", label: "Examination management guide" },
  academicsPublish: { href: "/help/guides/academics-publishing#publish-results", label: "Publishing guide" },
  academicsWithdraw: { href: "/help/guides/academics-publishing#withdraw-results", label: "Withdrawing results guide" },
  academicsPublishing: { href: "/help/guides/academics-publishing", label: "Publishing and correction guide" },
  academicsResults: { href: "/help/guides/academics-results", label: "Marks and results guide" },
  academicsDraftEdit: { href: "/help/guides/academics-results#edit-a-draft-result", label: "Editing draft results" },
  academicsImport: { href: "/help/guides/academics-marks-import", label: "Bulk marks import guide" },
  academicsCalculations: { href: "/help/guides/academics-calculations", label: "How SGPA and CGPA are calculated" },
  academicsPermissions: { href: "/help/guides/academics-permissions", label: "Academic permissions" },
  attendanceOverview: { href: "/help/guides/attendance-overview", label: "Attendance overview" },
  attendanceStudent: { href: "/help/guides/attendance-student", label: "Student attendance guide" },
  attendanceFaculty: { href: "/help/guides/attendance-faculty", label: "Marking attendance guide" },
  attendanceCorrections: { href: "/help/guides/attendance-faculty#correct-submitted-attendance", label: "Correcting attendance" },
  attendanceImport: { href: "/help/guides/attendance-import", label: "Attendance import guide" },
  attendanceEligibility: { href: "/help/guides/attendance-eligibility", label: "Eligibility and thresholds guide" },
  attendanceReports: { href: "/help/guides/attendance-reports", label: "Attendance reports guide" },
  attendanceFaq: { href: "/help/guides/attendance-faq", label: "Attendance FAQ" },
  students: { href: "/help/modules/students", label: "Student management guide" },
  users: { href: "/help/modules/user-management", label: "User management guide" },
  modulesPermissions: { href: "/help/modules/module-management", label: "Modules and permissions guide" },
  roles: { href: "/help/how-access-works", label: "How access works" },
  auditLogs: { href: "/help/modules/audit-logs", label: "Audit logs guide" },
  gettingStarted: { href: "/help/getting-started", label: "Getting started" },
} as const;

export type HelpLinkKey = keyof typeof HELP_LINKS;
