import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { authorizeModule, canAccessModule, withStudentIdentity } from "@/modules/access";
import { getAchievementHistory } from "@/modules/events";
import { and, clampPage, holdsPermission, pageOf, personMap, studentWhere } from "@/modules/mentoring";
import { getPlacementHistory } from "@/modules/placements";
import {
  ACHIEVEMENT_STATUSES_FOR,
  RECORD_SOURCES,
  VERIFICATION_MODULES,
  VERIFICATION_MODULE_KEYS,
  VERIFICATION_STATES,
  emptyCounts,
  fromAchievementStatus,
  fromPlacementStatus,
  sourceFromAchievement,
  sumCounts,
  type BreakdownRow,
  type CommonVerificationStatus,
  type VerificationActivity,
  type VerificationHistoryEntry,
  type VerificationItem,
  type VerificationModuleKey,
  type VerificationOverview,
} from "./shared";

export const verificationFilterSchema = z.object({
  module: z.enum(VERIFICATION_MODULE_KEYS).optional(),
  departmentId: z.string().uuid().optional(),
  admissionYear: z.coerce.number().int().min(1990).max(2100).optional(),
  status: z.enum(VERIFICATION_STATES).optional(),
  source: z.enum(RECORD_SOURCES).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(15),
});
export type VerificationFilter = z.infer<typeof verificationFilterSchema>;

const MODULE_RULES = {
  events: { moduleKey: "events", permission: "achievement:verify" },
  placements: { moduleKey: "placements", permission: "placement:verify" },
} as const;

interface Reviewable {
  key: VerificationModuleKey;
  scope: Prisma.StudentProfileWhereInput | undefined;
}

/**
 * Modules the actor may review: the verification module's VIEW action, plus for each source module its APPROVE action
 * and a verify grant. The student scope comes from that same grant, so the dashboard never reaches further than the
 * module's own review queue does. Conduct is deliberately not a source.
 */
async function reviewableModules(actor: Actor): Promise<Reviewable[]> {
  await authorizeModule(actor, "verification", "VIEW");
  const scoped = withStudentIdentity(actor);
  const result: Reviewable[] = [];
  for (const key of VERIFICATION_MODULE_KEYS) {
    const rule = MODULE_RULES[key];
    if (!(await canAccessModule(actor, rule.moduleKey, "APPROVE")) || !holdsPermission(scoped, rule.permission)) continue;
    result.push({ key, scope: studentWhere(scoped, rule.permission) });
  }
  if (!result.length) throw AppError.forbidden();
  return result;
}

type Counts = Record<CommonVerificationStatus, number>;

function studentFilter(r: Reviewable, f: Pick<VerificationFilter, "departmentId" | "admissionYear">, departmentOverride?: string | null): Prisma.StudentProfileWhereInput {
  const parts: (Prisma.StudentProfileWhereInput | undefined)[] = [r.scope];
  const department = departmentOverride !== undefined ? departmentOverride : f.departmentId;
  if (department === null) parts.push({ user: { profile: { is: { departmentId: null } } } });
  else if (department) parts.push({ user: { profile: { departmentId: department } } });
  if (f.admissionYear) parts.push({ admissionYear: f.admissionYear });
  return and(...parts);
}

function dateRange(f: Pick<VerificationFilter, "from" | "to">) {
  return f.from || f.to ? { createdAt: { gte: f.from, lte: f.to } } : {};
}

/** Source filter for achievements, whose provenance is the existing STUDENT / STAFF column. `null` = nothing can match. */
function achievementSourceClause(source: VerificationFilter["source"]): Prisma.AchievementWhereInput | null {
  if (!source) return {};
  if (source === "STUDENT_SUBMISSION") return { source: "STUDENT" };
  if (source === "OFFICIAL_STAFF") return { source: "STAFF" };
  return null;
}

const NONE = { id: { in: [] as string[] } };

function achievementWhere(r: Reviewable, f: VerificationFilter, departmentOverride?: string | null): Prisma.AchievementWhereInput {
  const source = achievementSourceClause(f.source);
  if (!source) return NONE;
  return { student: studentFilter(r, f, departmentOverride), ...source, ...dateRange(f) };
}

function placementWhere(r: Reviewable, f: VerificationFilter, departmentOverride?: string | null): Prisma.PlacementRecordWhereInput {
  return { student: studentFilter(r, f, departmentOverride), ...(f.source ? { source: f.source } : {}), ...dateRange(f) };
}

async function countByStatus(key: VerificationModuleKey, r: Reviewable, f: VerificationFilter, departmentOverride?: string | null): Promise<Counts> {
  const counts = emptyCounts();
  if (key === "events") {
    const rows = await prisma.achievement.groupBy({ by: ["status"], where: achievementWhere(r, f, departmentOverride), _count: { _all: true } });
    for (const row of rows) counts[fromAchievementStatus(row.status)] += row._count._all;
  } else {
    const rows = await prisma.placementRecord.groupBy({ by: ["verificationStatus"], where: placementWhere(r, f, departmentOverride), _count: { _all: true } });
    for (const row of rows) counts[fromPlacementStatus(row.verificationStatus)] += row._count._all;
  }
  return counts;
}

const addCounts = (a: Counts, b: Counts): Counts => ({ PENDING: a.PENDING + b.PENDING, VERIFIED: a.VERIFIED + b.VERIFIED, REJECTED: a.REJECTED + b.REJECTED, CORRECTION_REQUESTED: a.CORRECTION_REQUESTED + b.CORRECTION_REQUESTED });

const itemStudentSelect = { userId: true, user: { select: { name: true, profile: { select: { institutionalId: true, department: { select: { name: true } } } } } } } satisfies Prisma.StudentProfileSelect;

async function loadItems(modules: Reviewable[], f: VerificationFilter, limit: number): Promise<VerificationItem[]> {
  const asc = f.status === "PENDING";
  const order = asc ? "asc" : "desc";
  const rows = await Promise.all(
    modules.map(async (r): Promise<VerificationItem[]> => {
      const student = (s: Prisma.StudentProfileGetPayload<{ select: typeof itemStudentSelect }>) => ({
        id: s.userId,
        name: s.user.name,
        institutionalId: s.user.profile?.institutionalId ?? null,
        department: s.user.profile?.department?.name ?? null,
      });
      if (r.key === "events") {
        const where: Prisma.AchievementWhereInput = { ...achievementWhere(r, f), ...(f.status ? { status: { in: ACHIEVEMENT_STATUSES_FOR[f.status] } } : {}) };
        const list = await prisma.achievement.findMany({ where, select: { id: true, title: true, status: true, source: true, createdAt: true, student: { select: itemStudentSelect } }, orderBy: [{ createdAt: order }, { id: order }], take: limit });
        return list.map((a) => ({ module: "events", id: a.id, title: a.title, status: fromAchievementStatus(a.status), student: student(a.student), source: sourceFromAchievement(a.source), submittedAt: a.createdAt, route: VERIFICATION_MODULES.events.recordRoute(a.id) }));
      }
      const where: Prisma.PlacementRecordWhereInput = { ...placementWhere(r, f), ...(f.status ? { verificationStatus: f.status } : {}) };
      const list = await prisma.placementRecord.findMany({ where, select: { id: true, companyName: true, designation: true, verificationStatus: true, source: true, createdAt: true, student: { select: itemStudentSelect } }, orderBy: [{ createdAt: order }, { id: order }], take: limit });
      return list.map((p) => ({ module: "placements", id: p.id, title: `${p.companyName} · ${p.designation}`, status: fromPlacementStatus(p.verificationStatus), student: student(p.student), source: p.source, submittedAt: p.createdAt, route: VERIFICATION_MODULES.placements.recordRoute(p.id) }));
    }),
  );
  const sign = asc ? 1 : -1;
  return rows.flat().sort((a, b) => sign * (a.submittedAt.getTime() - b.submittedAt.getTime()) || a.id.localeCompare(b.id));
}

const ACHIEVEMENT_ACTIVITY = ["SUBMITTED", "RESUBMITTED", "APPROVED", "REJECTED", "CORRECTION_REQUESTED"] as const;
// An edit counts only when it moved the record between states (e.g. back to Pending after a correction).
const PLACEMENT_ACTIVITY = ["CREATED", "EDITED", "VERIFIED", "REJECTED", "CORRECTION_REQUESTED"] as const;

async function loadActivity(modules: Reviewable[], f: VerificationFilter, limit: number): Promise<VerificationActivity[]> {
  const raw = (
    await Promise.all(
      modules.map(async (r) => {
        if (r.key === "events") {
          const list = await prisma.achievementVerificationEvent.findMany({
            where: { action: { in: [...ACHIEVEMENT_ACTIVITY] }, achievement: achievementWhere(r, { ...f, from: undefined, to: undefined }) },
            select: { id: true, achievementId: true, fromStatus: true, toStatus: true, remarks: true, actorId: true, createdAt: true, achievement: { select: { title: true } } },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: limit,
          });
          return list.map((e) => ({ id: e.id, module: "events" as const, recordId: e.achievementId, recordTitle: e.achievement.title, from: e.fromStatus ? fromAchievementStatus(e.fromStatus) : null, to: fromAchievementStatus(e.toStatus), actorId: e.actorId, remarks: e.remarks, at: e.createdAt }));
        }
        const list = await prisma.placementRecordEvent.findMany({
          where: { action: { in: [...PLACEMENT_ACTIVITY] }, toStatus: { not: null }, placement: placementWhere(r, { ...f, from: undefined, to: undefined }) },
          select: { id: true, placementId: true, fromStatus: true, toStatus: true, remarks: true, actorId: true, createdAt: true, placement: { select: { companyName: true, designation: true } } },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: limit * 2,
        });
        return list.flatMap((e) => (e.toStatus && e.fromStatus !== e.toStatus ? [{ id: e.id, module: "placements" as const, recordId: e.placementId, recordTitle: `${e.placement.companyName} · ${e.placement.designation}`, from: e.fromStatus ? fromPlacementStatus(e.fromStatus) : null, to: fromPlacementStatus(e.toStatus), actorId: e.actorId, remarks: e.remarks, at: e.createdAt }] : []));
      }),
    )
  )
    .flat()
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, limit);
  const people = await personMap(raw.map((e) => e.actorId));
  return raw.map(({ actorId, ...e }) => ({ ...e, actor: people.get(actorId)?.name ?? "Removed user", route: VERIFICATION_MODULES[e.module].recordRoute(e.recordId) }));
}

const breakdownRow = (key: string, label: string, counts: Counts): BreakdownRow => ({ key, label, counts, total: sumCounts(counts) });

/**
 * Cross-module verification overview. It is a read-only visibility layer: every count comes from the source tables
 * (one record is counted once, in its own module), narrowed by the same scope the module's review queue applies, and
 * decisions stay in the modules' own review screens. Internal reviewer remarks are not returned, only the decision.
 */
export async function getVerificationOverview(actor: Actor, filter: VerificationFilter): Promise<VerificationOverview> {
  const allModules = await reviewableModules(actor);
  const modules = filter.module ? allModules.filter((m) => m.key === filter.module) : allModules;
  const departmentIds = (await Promise.all(allModules.map((m) => prisma.department.findMany({ where: m.scope ? { profiles: { some: { user: { studentProfile: m.scope } } } } : {}, select: { id: true } })))).flat().map((d) => d.id);
  const departments = await prisma.department.findMany({ where: { id: { in: [...new Set(departmentIds)] } }, select: { id: true, name: true }, orderBy: { name: "asc" } });

  const [perModule, perDepartment, unassigned, itemRows, activity, years] = await Promise.all([
    Promise.all(modules.map(async (m) => [m, await countByStatus(m.key, m, filter)] as const)),
    Promise.all(
      departments
        .filter((d) => !filter.departmentId || d.id === filter.departmentId)
        .map(async (d) => [d, (await Promise.all(modules.map((m) => countByStatus(m.key, m, filter, d.id)))).reduce(addCounts, emptyCounts())] as const),
    ),
    filter.departmentId ? Promise.resolve(emptyCounts()) : Promise.all(modules.map((m) => countByStatus(m.key, m, filter, null))).then((all) => all.reduce(addCounts, emptyCounts())),
    loadItems(modules, filter, filter.page * filter.pageSize),
    loadActivity(modules, filter, 10),
    Promise.all(allModules.map((m) => prisma.studentProfile.findMany({ where: m.scope, distinct: ["admissionYear"], select: { admissionYear: true } }))),
  ]);

  const totals = perModule.reduce((acc, [, c]) => addCounts(acc, c), emptyCounts());
  const total = filter.status ? totals[filter.status] : sumCounts(totals);
  const page = clampPage(total, filter.page, filter.pageSize);
  const rows = itemRows.slice((page - 1) * filter.pageSize, page * filter.pageSize);
  const byDepartment = perDepartment.map(([d, c]) => breakdownRow(d.id, d.name, c)).filter((r) => r.total > 0);
  if (sumCounts(unassigned) > 0) byDepartment.push(breakdownRow("none", "No department", unassigned));

  return {
    totals,
    byModule: perModule.map(([m, c]) => breakdownRow(m.key, VERIFICATION_MODULES[m.key].label, c)),
    byDepartment,
    items: pageOf(rows, total, page, filter.pageSize),
    activity,
    modules: allModules.map((m) => ({ key: m.key, label: VERIFICATION_MODULES[m.key].label, reviewRoute: VERIFICATION_MODULES[m.key].reviewRoute })),
    departments,
    admissionYears: [...new Set(years.flat().map((y) => y.admissionYear))].sort((a, b) => b - a),
  };
}

/**
 * The verification journey of one record, in the common vocabulary. Authorization, confidentiality (placement package
 * values never appear here) and what a student may see are enforced by the owning module's history reader; this
 * function only normalizes what that reader returns.
 */
export async function getVerificationHistory(actor: Actor, module: VerificationModuleKey, recordId: string): Promise<VerificationHistoryEntry[]> {
  if (module === "events") {
    const { events } = await getAchievementHistory(actor, recordId);
    return events.map((e) => ({ id: e.id, label: e.action, from: e.fromStatus ? fromAchievementStatus(e.fromStatus) : null, to: fromAchievementStatus(e.toStatus), actor: e.actor?.name ?? null, remarks: e.remarks, at: e.createdAt }));
  }
  const events = await getPlacementHistory(actor, recordId);
  return events
    .filter((e) => e.action === "CREATED" || e.toStatus)
    .map((e) => ({ id: e.id, label: e.action, from: e.fromStatus ? fromPlacementStatus(e.fromStatus) : null, to: e.toStatus ? fromPlacementStatus(e.toStatus) : null, actor: e.actor?.name ?? null, remarks: e.remarks, at: e.createdAt }));
}
