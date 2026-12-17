import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { programYear } from "@/modules/institution/shared";
import { userNames } from "./data";
import type { LectureTypeValue } from "./engine";
import { assertStaffReport, getOverview, scopedLectureWhere } from "./progress";
import { authorizeSchedule } from "./scope";
import { isoDate, todayIso, type LectureFilter, type LectureStatusValue, type FacultyProgress, type OverviewData, type SectionProgress, type SubjectProgress } from "./shared";

export const PAGE_SIZE = 25;

/** The semester an unfiltered report opens on: the calendar running today, else the most recent one. Pure; used by the pages. */
export function defaultPeriod(calendars: { academicYear: string; semester: number; startDate: string; endDate: string }[], today: string = todayIso()): { academicYear: string; semester: number } | null {
  const running = calendars.filter((c) => c.startDate <= today && today <= c.endDate).sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
  const latest = [...calendars].sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
  const pick = running ?? latest;
  return pick ? { academicYear: pick.academicYear, semester: pick.semester } : null;
}

const HEALTH_RANK = { CRITICAL: 0, ATTENTION: 1, NOT_SCHEDULED: 2, NOT_PLANNED: 3, ON_TRACK: 4 } as const;

export interface ProgressReport {
  /** SECTIONS: one row per section; SUBJECTS: the subjects of the section chosen with `sectionId`. */
  level: "SECTIONS" | "SUBJECTS";
  totals: OverviewData["totals"];
  timetable: OverviewData["timetable"];
  section: SectionProgress | null;
  sections: SectionProgress[];
  subjects: SubjectProgress[];
  /** Faculty-wise rows for the whole selection (SECTIONS level); not paged because there is one row per faculty member. */
  faculty: FacultyProgress[];
  total: number;
  page: number;
  pageSize: number;
  attendanceTruncated: boolean;
  weekly: OverviewData["weekly"];
}

/**
 * Section-wise progress, or the subject-wise progress of one section (drill-down). Built from `getOverview`, so the numbers
 * are the Overview's numbers; this only orders (worst schedule pace first) and pages them. Scope is applied there, so a faculty
 * member only ever sees their own teaching and a department user only their departments.
 */
export async function getProgressReport(actor: Actor, filter: LectureFilter, opts: { sectionId?: string; page?: number; pageSize?: number } = {}): Promise<ProgressReport> {
  const overview = await getOverview(actor, filter);
  const pageSize = Math.min(Math.max(opts.pageSize ?? PAGE_SIZE, 1), 200);
  const page = Math.max(opts.page ?? 1, 1);
  const slice = <T,>(rows: T[]) => rows.slice((page - 1) * pageSize, page * pageSize);
  const base = { totals: overview.totals, timetable: overview.timetable, attendanceTruncated: overview.attendanceTruncated, weekly: overview.weekly, page, pageSize };

  if (opts.sectionId) {
    const subjects = overview.subjects.filter((s) => s.sectionId === opts.sectionId).sort((a, b) => HEALTH_RANK[a.health.status] - HEALTH_RANK[b.health.status] || a.subjectCode.localeCompare(b.subjectCode));
    const section = overview.sections.find((s) => s.sectionId === opts.sectionId) ?? null;
    return { ...base, level: "SUBJECTS", section, sections: [], faculty: [], subjects: slice(subjects), total: subjects.length };
  }
  const sections = [...overview.sections].sort((a, b) => HEALTH_RANK[a.health.status] - HEALTH_RANK[b.health.status] || a.programLabel.localeCompare(b.programLabel) || a.sectionName.localeCompare(b.sectionName));
  return { ...base, level: "SECTIONS", section: null, sections: slice(sections), subjects: [], faculty: overview.faculty, total: sections.length };
}

// Extra classes -------------------------------------------------------------------------------------------

export interface ExtraBreakdownRow {
  id: string;
  label: string;
  /** Extra classes with a live slot (scheduled or completed), like the required counts. Never added to required completion. */
  scheduled: number;
  completed: number;
  cancelled: number;
  notConducted: number;
}

export interface ExtraClassRow {
  id: string;
  date: string;
  subjectCode: string;
  sectionName: string;
  programLabel: string;
  facultyName: string;
  type: LectureTypeValue;
  status: LectureStatusValue;
  reason: string | null;
}

export interface ExtraClassReport {
  totals: { scheduled: number; completed: number; cancelled: number; notConducted: number; upcoming: number };
  bySubject: ExtraBreakdownRow[];
  bySection: ExtraBreakdownRow[];
  byFaculty: ExtraBreakdownRow[];
  reasons: { rows: ExtraClassRow[]; total: number; page: number; pageSize: number };
}

/**
 * Everything about extra classes in the viewer's scope, apart from the required lectures: counts, a subject, section and
 * faculty breakdown, and a paged list with the reason each was held. Grouping is done by the database over all matching rows.
 */
export async function getExtraClassReport(actor: Actor, filter: LectureFilter, paging: { page?: number; pageSize?: number } = {}): Promise<ExtraClassReport> {
  await authorizeSchedule(actor, "VIEW", "schedule:read");
  assertStaffReport(actor);
  const empty: ExtraClassReport = { totals: { scheduled: 0, completed: 0, cancelled: 0, notConducted: 0, upcoming: 0 }, bySubject: [], bySection: [], byFaculty: [], reasons: { rows: [], total: 0, page: 1, pageSize: PAGE_SIZE } };
  const where = await scopedLectureWhere(actor, { ...filter, kind: "EXTRA", from: undefined, to: undefined, status: undefined, type: filter.type });
  if (!where) return empty;
  const pageSize = Math.min(Math.max(paging.pageSize ?? PAGE_SIZE, 1), 200);
  const page = Math.max(paging.page ?? 1, 1);
  const today = new Date(`${todayIso()}T00:00:00Z`);

  const [groups, upcoming, total, rows] = await Promise.all([
    prisma.lectureSession.groupBy({ by: ["subjectId", "sectionId", "facultyId", "status"], where, _count: { _all: true } }),
    prisma.lectureSession.count({ where: { AND: [where, { status: "SCHEDULED", date: { gte: today } }] } }),
    prisma.lectureSession.count({ where }),
    prisma.lectureSession.findMany({
      where,
      orderBy: [{ date: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: { id: true, date: true, type: true, status: true, extraReason: true, facultyId: true, subject: { select: { code: true } }, section: { select: { name: true, admissionYear: true, program: { select: { code: true } } } } },
    }),
  ]);
  if (!groups.length) return { ...empty, reasons: { rows: [], total, page, pageSize } };

  const [subjects, sections, names] = await Promise.all([
    prisma.subject.findMany({ where: { id: { in: [...new Set(groups.map((g) => g.subjectId))] } }, select: { id: true, code: true, name: true } }),
    prisma.section.findMany({ where: { id: { in: [...new Set(groups.map((g) => g.sectionId))] } }, select: { id: true, name: true, admissionYear: true, program: { select: { code: true } } } }),
    userNames(prisma, [...groups.map((g) => g.facultyId), ...rows.map((r) => r.facultyId)]),
  ]);
  const subjectLabel = new Map(subjects.map((s) => [s.id, `${s.code} · ${s.name}`]));
  const sectionLabel = new Map(sections.map((s) => [s.id, `${programYear(s.program.code, s.admissionYear)} · Section ${s.name}`]));

  const roll = (keyOf: (g: (typeof groups)[number]) => string, labelOf: (id: string) => string): ExtraBreakdownRow[] => {
    const out = new Map<string, ExtraBreakdownRow>();
    for (const g of groups) {
      const id = keyOf(g);
      const row = out.get(id) ?? { id, label: labelOf(id), scheduled: 0, completed: 0, cancelled: 0, notConducted: 0 };
      const n = g._count._all;
      if (g.status === "SCHEDULED" || g.status === "COMPLETED") row.scheduled += n;
      if (g.status === "COMPLETED") row.completed += n;
      if (g.status === "CANCELLED") row.cancelled += n;
      if (g.status === "NOT_CONDUCTED") row.notConducted += n;
      out.set(id, row);
    }
    return [...out.values()].sort((a, b) => b.scheduled - a.scheduled || a.label.localeCompare(b.label));
  };

  const count = (status: LectureStatusValue[]) => groups.filter((g) => status.includes(g.status)).reduce((n, g) => n + g._count._all, 0);
  return {
    totals: { scheduled: count(["SCHEDULED", "COMPLETED"]), completed: count(["COMPLETED"]), cancelled: count(["CANCELLED"]), notConducted: count(["NOT_CONDUCTED"]), upcoming },
    bySubject: roll((g) => g.subjectId, (id) => subjectLabel.get(id) ?? "Subject"),
    bySection: roll((g) => g.sectionId, (id) => sectionLabel.get(id) ?? "Section"),
    byFaculty: roll((g) => g.facultyId, (id) => names.get(id) ?? "Unknown faculty"),
    reasons: {
      total,
      page,
      pageSize,
      rows: rows.map((r) => ({ id: r.id, date: isoDate(r.date), subjectCode: r.subject.code, sectionName: r.section.name, programLabel: programYear(r.section.program.code, r.section.admissionYear), facultyName: names.get(r.facultyId) ?? "Unknown faculty", type: r.type, status: r.status, reason: r.extraReason })),
    },
  };
}
