import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { and, studentRefSelect, studentWhere, toStudentRef } from "@/modules/mentoring";
import { toAchievementViews, achievementFilters, include as achievementInclude, viewContext } from "./achievements";
import { toParticipationViews } from "./participation";
import type { DashboardFilter, StudentEventsFilter } from "./schemas";
import { authorizeForStudent, authorizeList, canVerifyFor, canWriteFor, moduleActions } from "./scope";
import {
  ACHIEVEMENT_CATEGORY_LABELS,
  AWARD_CATEGORIES,
  COMPETITION_CATEGORIES,
  academicYearRange,
  recentAcademicYears,
  todayUtc,
  type CountRow,
  type EventsDashboard,
  type EventsOptions,
  type StudentEventsView,
  type TimelineItem,
  type TopStudentRow,
} from "./shared";

const OPEN = ["PENDING_VERIFICATION", "UNDER_REVIEW"] as const;
const CERTIFICATE_KINDS = ["CERTIFICATE", "PARTICIPATION_CERTIFICATE", "AWARD_DOCUMENT"] as const;
const TOP_STUDENTS = 10;

export async function getEventsOptions(actor: Actor): Promise<EventsOptions> {
  const scoped = await authorizeList(actor);
  const where: Prisma.StudentProfileWhereInput = and<Prisma.StudentProfileWhereInput>(studentWhere(scoped, "achievement:read"));
  const [deptRows, years] = await Promise.all([
    prisma.userProfile.findMany({ where: { user: { studentProfile: { is: where } } }, distinct: ["departmentId"], select: { department: { select: { id: true, name: true } } } }),
    prisma.studentProfile.findMany({ where, distinct: ["admissionYear"], select: { admissionYear: true }, take: 100 }),
  ]);
  return {
    departments: deptRows.flatMap((r) => (r.department ? [r.department] : [])).sort((a, b) => a.name.localeCompare(b.name)),
    batches: years.map((y) => y.admissionYear).sort((a, b) => b - a),
    academicYears: recentAcademicYears(),
  };
}

const dateRange = (year: string | undefined) => {
  const range = year ? academicYearRange(year) : null;
  return range ? { gte: range.gte, lt: range.lt } : undefined;
};

/**
 * Every figure is counted from verified records inside the viewer's own scope. Counts per student come from grouped
 * queries, so the work grows with the number of students with records, not with the number of records.
 */
export async function getEventsDashboard(actor: Actor, filter: DashboardFilter): Promise<EventsDashboard> {
  const scoped = await authorizeList(actor);
  if (actor.roles.every((r) => r === "STUDENT")) throw AppError.forbidden();
  const actions = await moduleActions(actor);
  const unrestricted = studentWhere(scoped, "achievement:read") === undefined;

  const studentRel = and<Prisma.StudentProfileWhereInput>(
    studentWhere(scoped, "achievement:read"),
    filter.departmentId ? { user: { profile: { departmentId: filter.departmentId } } } : undefined,
    filter.admissionYear ? { admissionYear: filter.admissionYear } : undefined,
  );
  const range = dateRange(filter.academicYear);
  const today = todayUtc();
  const participationWhere: Prisma.EventParticipationWhereInput = { verificationStatus: "APPROVED", student: studentRel, ...(range ? { participationDate: range } : {}) };
  const achievementWhere: Prisma.AchievementWhereInput = { status: "APPROVED", student: studentRel, ...(range ? { achievementDate: range } : {}) };
  const wholeInstitution = unrestricted && !filter.departmentId && !filter.admissionYear;
  const eventScope: Prisma.EventWhereInput = {
    cancelledAt: null,
    ...(range ? { startDate: range } : {}),
    ...(wholeInstitution ? {} : { participations: { some: { verificationStatus: "APPROVED", student: studentRel } } }),
  };
  const verifyScope = studentWhere(scoped, "achievement:verify");

  const [conducted, upcoming, participationByStudent, achievementByStudent, awards, categories, pending] = await Promise.all([
    prisma.event.count({ where: { ...eventScope, startDate: { ...(range ?? {}), lte: today } } }),
    prisma.event.count({ where: { ...eventScope, startDate: { ...(range ?? {}), gt: today } } }),
    prisma.eventParticipation.groupBy({ by: ["studentId"], where: participationWhere, _count: { _all: true } }),
    prisma.achievement.groupBy({ by: ["studentId"], where: achievementWhere, _count: { _all: true } }),
    prisma.achievement.count({ where: { ...achievementWhere, category: { in: [...AWARD_CATEGORIES] } } }),
    prisma.achievement.groupBy({ by: ["category"], where: achievementWhere, _count: { _all: true } }),
    actions.approve
      ? prisma.achievement.count({
          where: and<Prisma.AchievementWhereInput>(
            { status: { in: [...OPEN] }, ...(range ? { achievementDate: range } : {}) },
            { student: and<Prisma.StudentProfileWhereInput>(verifyScope, filter.departmentId ? { user: { profile: { departmentId: filter.departmentId } } } : undefined, filter.admissionYear ? { admissionYear: filter.admissionYear } : undefined) },
          ),
        })
      : Promise.resolve(null),
  ]);

  const participations = new Map(participationByStudent.map((r) => [r.studentId, r._count._all]));
  const achievements = new Map(achievementByStudent.map((r) => [r.studentId, r._count._all]));
  const ids = [...new Set([...participations.keys(), ...achievements.keys()])];
  const students = ids.length ? await prisma.studentProfile.findMany({ where: { userId: { in: ids } }, select: { ...studentRefSelect, user: { select: { name: true, profile: { select: { institutionalId: true, departmentId: true, department: { select: { name: true } } } } } } } }) : [];

  const buckets = (keyOf: (s: (typeof students)[number]) => { key: string; label: string }) => {
    const rows = new Map<string, CountRow>();
    for (const s of students) {
      const { key, label } = keyOf(s);
      const row = rows.get(key) ?? { key, label, participations: 0, achievements: 0, students: 0 };
      row.participations += participations.get(s.userId) ?? 0;
      row.achievements += achievements.get(s.userId) ?? 0;
      row.students += 1;
      rows.set(key, row);
    }
    return [...rows.values()];
  };

  const top: TopStudentRow[] = students
    .map((s) => ({ student: toStudentRef(s), verifiedAchievements: achievements.get(s.userId) ?? 0, participations: participations.get(s.userId) ?? 0 }))
    .filter((r) => r.verifiedAchievements > 0)
    .sort((a, b) => b.verifiedAchievements - a.verifiedAchievements || b.participations - a.participations || a.student.name.localeCompare(b.student.name) || a.student.id.localeCompare(b.student.id))
    .slice(0, TOP_STUDENTS);

  return {
    scopeLabel: unrestricted ? "All students" : scoped.roles.includes("MENTOR") && !scoped.roles.includes("HOD_DEAN") && !scoped.roles.includes("FACULTY") ? "Your assigned students" : "Your department",
    eventsConducted: conducted,
    upcomingEvents: upcoming,
    participationRecords: [...participations.values()].reduce((n, v) => n + v, 0),
    verifiedAchievements: [...achievements.values()].reduce((n, v) => n + v, 0),
    pendingVerifications: pending,
    awardsAndRecognitions: awards,
    byDepartment: buckets((s) => ({ key: s.user.profile?.departmentId ?? "none", label: s.user.profile?.department?.name ?? "No department" })).sort((a, b) => b.participations - a.participations || a.label.localeCompare(b.label)),
    byBatch: buckets((s) => ({ key: String(s.admissionYear), label: `Batch ${s.admissionYear}` })).sort((a, b) => b.key.localeCompare(a.key)),
    byCategory: categories
      .map((c) => ({ key: c.category, label: ACHIEVEMENT_CATEGORY_LABELS[c.category], count: c._count._all }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
    topStudents: top,
  };
}

/**
 * Everything the profile's Events & Achievements tab shows. It authorizes against the student, shows only approved
 * records, and reveals the pending count and the option to look at other statuses to staff who may verify or record.
 */
export async function getStudentEvents(actor: Actor, studentId: string, filter: StudentEventsFilter = {}): Promise<StudentEventsView> {
  const { scoped, resource } = await authorizeForStudent(actor, "VIEW", "achievement:read", studentId);
  const actions = await moduleActions(actor);
  const privileged = canVerifyFor(scoped, resource, actions) || canWriteFor(scoped, resource, actions);
  const status = privileged ? (filter.status ?? "APPROVED") : "APPROVED";
  const range = dateRange(filter.academicYear);
  const achievementOnly = !!(filter.category || filter.level);

  const achievementWhere: Prisma.AchievementWhereInput = { ...achievementFilters({ studentId, category: filter.category, level: filter.level, eventCategory: filter.eventCategory, academicYear: filter.academicYear }), status };
  const approvedAchievements: Prisma.AchievementWhereInput = { ...achievementWhere, status: "APPROVED" };
  const participationWhere: Prisma.EventParticipationWhereInput = {
    studentId,
    verificationStatus: "APPROVED",
    ...(filter.eventCategory ? { event: { category: filter.eventCategory } } : {}),
    ...(range ? { participationDate: range } : {}),
  };
  const noParticipation = achievementOnly || (privileged && status !== "APPROVED");

  const [achievementRows, participationRows, total, awards, competitions, competitionEvents, participated, certificates, pending] = await Promise.all([
    prisma.achievement.findMany({ where: achievementWhere, include: achievementInclude, orderBy: [{ achievementDate: "desc" }, { id: "asc" }], take: 200 }),
    noParticipation
      ? Promise.resolve([])
      : prisma.eventParticipation.findMany({
          where: participationWhere,
          include: { student: { select: studentRefSelect }, event: { select: { id: true, name: true, category: true, startDate: true, endDate: true, cancelledAt: true } } },
          orderBy: [{ participationDate: "desc" }, { id: "asc" }],
          take: 200,
        }),
    prisma.achievement.count({ where: approvedAchievements }),
    prisma.achievement.count({ where: { ...approvedAchievements, category: { in: [...AWARD_CATEGORIES] } } }),
    prisma.achievement.count({ where: { ...approvedAchievements, category: { in: [...COMPETITION_CATEGORIES] } } }),
    achievementOnly ? Promise.resolve(0) : prisma.eventParticipation.count({ where: { ...participationWhere, event: { category: { in: ["HACKATHON", "TECHNICAL_COMPETITION"] }, ...(filter.eventCategory ? { category: filter.eventCategory } : {}) } } }),
    achievementOnly ? Promise.resolve(0) : prisma.eventParticipation.count({ where: participationWhere }),
    prisma.eventDocument.count({
      where: {
        studentId,
        removedAt: null,
        kind: { in: [...CERTIFICATE_KINDS] },
        OR: [{ achievement: approvedAchievements }, ...(achievementOnly ? [] : [{ participation: participationWhere }])],
      },
    }),
    privileged ? prisma.achievement.count({ where: { studentId, status: { in: [...OPEN] } } }) : Promise.resolve(null),
  ]);

  const ctx = await viewContext(actor, scoped);
  const [achievements, participations] = await Promise.all([toAchievementViews(achievementRows, ctx), toParticipationViews(participationRows)]);
  const timeline: TimelineItem[] = [
    ...achievements.map((a): TimelineItem => ({ id: `a-${a.id}`, kind: "ACHIEVEMENT", at: a.achievementDate, title: a.title, detail: [a.position, a.eventName ?? a.organizer].filter(Boolean).join(" · ") || null, category: ACHIEVEMENT_CATEGORY_LABELS[a.category], level: a.level, status: a.status, href: `/events/achievements/${a.id}` })),
    ...participations.map((p): TimelineItem => ({ id: `p-${p.id}`, kind: "PARTICIPATION", at: p.participationDate, title: p.event.name, detail: [p.result, p.position].filter(Boolean).join(" · ") || null, category: "Participation", level: null, status: p.verificationStatus, href: null })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime() || a.id.localeCompare(b.id));

  return {
    summary: {
      totalAchievements: total,
      eventsParticipated: participated,
      awardsAndRecognitions: awards,
      hackathonsAndCompetitions: competitions + competitionEvents,
      certificates,
      approvedRecords: total + participated,
      pendingVerification: pending,
    },
    timeline,
    achievements,
    participations,
    seesUnverified: privileged,
    canRecord: canWriteFor(scoped, resource, actions),
    academicYears: recentAcademicYears(),
  };
}
