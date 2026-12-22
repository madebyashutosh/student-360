import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { getAcademicDashboard, getResultCompleteness, listExaminations, listMarksImports } from "@/modules/academics";
import type { ActionItem, BarRow, ListItem, Metric, RoleBuild, Widget } from "../shared";
import { guard, plural, shortDate } from "../util";

const dateOf = (d: Date): string => d.toISOString().slice(0, 10);

/** Examination staff: academic records of the actor's own department(s), as the academics services scope them. */
export async function buildExam(actor: Actor): Promise<RoleBuild> {
  const [departments, academics, completeness, exams, imports] = await Promise.all([
    actor.departmentIds?.length ? prisma.department.findMany({ where: { id: { in: actor.departmentIds } }, select: { name: true }, orderBy: { name: "asc" } }) : Promise.resolve([]),
    guard(() => getAcademicDashboard(actor)),
    guard(() => getResultCompleteness(actor)),
    guard(() => listExaminations(actor)),
    guard(() => listMarksImports(actor)),
  ]);

  const staged = imports?.filter((i) => i.status === "STAGED") ?? [];
  const withIssues = imports?.filter((i) => i.status === "IMPORTED" && i.skipped && i.skipped.invalid + i.skipped.missingStudents + i.skipped.duplicates > 0) ?? [];
  const draftExams = exams?.filter((e) => e.drafts > 0) ?? [];
  const draftResults = draftExams.reduce((n, e) => n + e.drafts, 0);

  const metrics: Metric[] = [];
  const actions: ActionItem[] = [];
  const widgets: Widget[] = [];
  const notices: NonNullable<RoleBuild["notices"]> = [];

  if (exams || academics)
    metrics.push({
      key: "drafts",
      label: "Draft results to publish",
      value: String(academics?.pendingDrafts ?? draftResults),
      context: `${plural(draftExams.length, "examination")} with unpublished marks`,
      href: "/academics/examinations",
      tone: (academics?.pendingDrafts ?? draftResults) > 0 ? "warning" : "success",
    });
  if (imports)
    metrics.push({
      key: "uploads",
      label: "Uploads needing attention",
      value: String(staged.length + withIssues.length),
      context: `${staged.length} staged, ${withIssues.length} with skipped rows · ${imports.length} recent uploads`,
      href: "/academics/marks",
      tone: staged.length + withIssues.length > 0 ? "warning" : "success",
    });
  if (completeness)
    metrics.push({
      key: "incomplete",
      label: "Incomplete academic records",
      value: String(completeness.missingLatestSemester),
      context: `of ${completeness.activeStudents} active students · no published result for the last completed semester`,
      href: "/academics",
      tone: completeness.missingLatestSemester > 0 ? "warning" : "success",
    });
  if (academics)
    metrics.push({
      key: "backlogs",
      label: "Students with active backlogs",
      value: String(academics.withActiveBacklogs),
      context: `of ${academics.withPublishedResults} students with published results`,
      href: "/academics",
    });

  if (staged.length > 0) {
    const oldest = staged.map((i) => dateOf(i.uploadedAt)).sort()[0];
    actions.push({ key: "staged-uploads", title: "Marks uploads not yet imported", detail: "Staged files waiting to be mapped and committed", count: staged.length, due: oldest, overdue: true, priority: 1, href: "/academics/marks", cta: "Continue import" });
  }
  if (withIssues.length > 0)
    actions.push({ key: "import-errors", title: "Review import errors", detail: "Imports that skipped invalid, duplicate or unmatched rows", count: withIssues.length, priority: 2, href: "/academics/marks", cta: "Review imports" });
  if (draftExams.length > 0)
    actions.push({ key: "publish-drafts", title: "Publish draft results", detail: `${plural(draftResults, "result")} across ${plural(draftExams.length, "examination")}`, count: draftExams.length, priority: 2, href: "/academics/examinations", cta: "Review and publish" });
  if (completeness && completeness.missingLatestSemester > 0) {
    actions.push({ key: "incomplete-records", title: "Complete academic records", detail: "Active students with no published result for their last completed semester", count: completeness.missingLatestSemester, priority: 3, href: "/academics", cta: "Open academics" });
    notices.push({ tone: "warning", text: `${plural(completeness.missingLatestSemester, "student")} have no published result for the semester they last completed.`, href: "/academics" });
  }

  if (imports)
    widgets.push({
      key: "recent-uploads",
      title: "Recent marks uploads",
      href: "/academics/marks",
      width: "full",
      body: {
        kind: "table",
        filterable: true,
        empty: "No marks have been uploaded yet.",
        columns: [
          { key: "file", label: "File", sortable: true },
          { key: "exam", label: "Examination", sortable: true },
          { key: "rows", label: "Rows", align: "right", sortable: true },
          { key: "imported", label: "Imported", align: "right", sortable: true },
          { key: "status", label: "Status", sortable: true },
          { key: "uploaded", label: "Uploaded", sortable: true },
        ],
        rows: imports.slice(0, 8).map((i) => {
          const skipped = i.skipped ? i.skipped.invalid + i.skipped.missingStudents + i.skipped.duplicates : 0;
          return {
            id: i.id,
            href: "/academics/marks",
            cells: {
              file: i.fileName,
              exam: i.examinationLabel,
              rows: i.rowCount,
              imported: i.importedCount,
              status: i.status === "STAGED" ? { text: "Staged", tone: "warning" as const } : skipped ? { text: `Imported, ${skipped} skipped`, tone: "warning" as const } : { text: "Imported", tone: "success" as const },
              uploaded: { text: `${shortDate(dateOf(i.uploadedAt))} · ${i.uploadedBy}`, sort: dateOf(i.uploadedAt) },
            },
          };
        }),
      },
    });

  if (withIssues.length > 0)
    widgets.push({
      key: "import-errors",
      title: "Imports with errors",
      description: "Rows skipped when the file was committed",
      href: "/academics/marks",
      body: {
        kind: "list",
        empty: "No import errors.",
        items: withIssues.slice(0, 6).map((i): ListItem => {
          const s = i.skipped;
          const parts = s ? [s.invalid && `${s.invalid} invalid`, s.missingStudents && `${s.missingStudents} unmatched students`, s.duplicates && `${s.duplicates} duplicates`].filter(Boolean) : [];
          return { id: i.id, title: i.fileName, subtitle: `${i.examinationLabel} · ${parts.join(", ")}`, badge: { label: "Review", tone: "warning" }, href: "/academics/marks" };
        }),
      },
    });

  if (draftExams.length > 0)
    widgets.push({
      key: "draft-exams",
      title: "Examinations with unpublished marks",
      href: "/academics/examinations",
      body: {
        kind: "list",
        empty: "Nothing waiting to be published.",
        items: draftExams.slice(0, 6).map((e): ListItem => ({ id: e.id, title: `${e.name} · Semester ${e.semester}`, subtitle: `${e.programName} ${e.admissionYear}`, meta: `${e.drafts} draft / ${e.published} published`, href: "/academics/examinations" })),
      },
    });

  if (completeness && completeness.bySemester.length > 0)
    widgets.push({
      key: "semester-completion",
      title: "Result completion by semester",
      description: "Share of recorded results that are published",
      href: "/academics/examinations",
      body: {
        kind: "bars",
        empty: "No results yet.",
        rows: completeness.bySemester.map((s): BarRow => {
          const total = s.published + s.drafts;
          return { key: String(s.semester), label: `Semester ${s.semester}`, value: s.published, max: Math.max(total, 1), display: `${s.published} of ${total}`, hint: s.drafts ? `${s.drafts} still draft` : "All published", tone: s.drafts ? "warning" : "success" };
        }),
      },
    });

  if (academics)
    widgets.push({
      key: "backlog-stats",
      title: "Results and backlogs",
      description: "Published results only",
      href: "/academics",
      body: {
        kind: "table",
        empty: "No published results yet.",
        columns: [
          { key: "semester", label: "Semester", sortable: true },
          { key: "students", label: "Students", align: "right", sortable: true },
          { key: "sgpa", label: "Average SGPA", align: "right", sortable: true },
          { key: "pass", label: "Pass rate", align: "right", sortable: true },
        ],
        rows: academics.semesters.map((s) => ({
          id: String(s.semester),
          cells: {
            semester: { text: `Semester ${s.semester}`, sort: s.semester },
            students: s.students,
            sgpa: { text: s.averageSgpa === null ? "—" : s.averageSgpa.toFixed(2), sort: s.averageSgpa ?? 0 },
            pass: { text: s.passRate === null ? "—" : `${s.passRate.toFixed(1)}%`, sort: s.passRate ?? 0, tone: s.passRate !== null && s.passRate < 70 ? ("warning" as const) : undefined },
          },
        })),
      },
    });

  return {
    context: [departments.map((d) => d.name).join(", ") || "Examination records", "Marks, results and backlogs"],
    metrics,
    actions,
    quickActions: [
      { key: "upload", label: "Upload marks", href: "/academics/marks", icon: "upload" },
      { key: "errors", label: "Review import errors", href: "/academics/marks", icon: "file-warning" },
      { key: "results", label: "Manage academic results", href: "/academics/examinations", icon: "graduation-cap" },
    ],
    widgets,
    notices,
  };
}
