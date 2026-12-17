import { Prisma } from "@/generated/prisma/client";
import type { Db } from "./data";
import { addDays, weekStart } from "./engine";
import { emptyProgress, type ProgressSummary, type TypeProgress, type WeekPoint } from "./calc";

/**
 * Database-side aggregation for the reports. One statement computes every plan's required, scheduled, completed, cancelled
 * and expected counts per lecture type; one computes the extra-class and per-status counts. The application receives a few
 * numbers per plan instead of every planned session and lecture row, so cost follows the number of plans, not lectures.
 *
 * These are the same definitions as `summarizeProgress` (calc.ts), which stays as the plain-TypeScript reference the tests
 * compare against:
 *  - required: planned sessions; scheduled: sessions with a live (scheduled or completed) baseline lecture;
 *    completed: sessions with a completed baseline lecture; pending and unscheduled follow from those;
 *  - cancelled: baseline lecture rows cancelled or not conducted, by the planned session's type;
 *  - expected: sessions due by today: the first date a session was scheduled, or for a session with no lecture the date the
 *    even spread of the plan over the section's window gives it;
 *  - extra: lectures of kind EXTRA, by the lecture's own type, never mixed into the required counters.
 */

export interface PlanWindow {
  /** First date of the section's semester window and its length in days (at least 1). */
  start: string;
  spanDays: number;
}

interface RequiredRow { plan_id: string; type: "THEORY" | "PRACTICAL"; required: number; scheduled: number; completed: number; cancelled: number; expected: number }
interface LectureRow { plan_id: string; type: "THEORY" | "PRACTICAL"; extra_scheduled: number; extra_completed: number }
interface StatusRow { plan_id: string; upcoming: number; cancelled: number; not_conducted: number; overdue: number }

export async function loadPlanProgress(db: Db, planIds: string[], today: string, windows: Map<string, PlanWindow>): Promise<Map<string, ProgressSummary>> {
  const out = new Map<string, ProgressSummary>(planIds.map((id) => [id, emptyProgress()]));
  if (planIds.length === 0) return out;
  const win = JSON.stringify([...windows].map(([p, w]) => ({ p, s: w.start, n: w.spanDays })));

  const [required, lectures, statuses] = await Promise.all([
    db.$queryRaw<RequiredRow[]>(Prisma.sql`
      WITH win AS (SELECT * FROM jsonb_to_recordset(${win}::jsonb) AS w(p uuid, s date, n int)),
      ps AS (
        SELECT s.id, s."planId" AS plan_id, s.type,
               row_number() OVER (PARTITION BY s."planId" ORDER BY s.sequence) - 1 AS idx,
               count(*) OVER (PARTITION BY s."planId") AS n
        FROM planned_lecture_session s WHERE s."planId" = ANY(${planIds}::uuid[])
      ),
      lec AS (
        SELECT l."plannedSessionId" AS sid,
               bool_or(l.status IN ('SCHEDULED','COMPLETED')) AS live,
               bool_or(l.status = 'COMPLETED') AS done,
               min(l."originalDate") AS first_date,
               count(*) FILTER (WHERE l.status IN ('CANCELLED','NOT_CONDUCTED')) AS lost
        FROM lecture_session l
        WHERE l.kind = 'BASELINE' AND l."plannedSessionId" IS NOT NULL AND l."planId" = ANY(${planIds}::uuid[])
        GROUP BY l."plannedSessionId"
      )
      SELECT ps.plan_id, ps.type::text AS type,
             count(*)::int AS required,
             count(*) FILTER (WHERE lec.live)::int AS scheduled,
             count(*) FILTER (WHERE lec.done)::int AS completed,
             coalesce(sum(lec.lost), 0)::int AS cancelled,
             count(*) FILTER (WHERE coalesce(lec.first_date, CASE WHEN w.s IS NULL THEN NULL ELSE w.s + floor(ps.idx::numeric * w.n / ps.n)::int END) <= ${today}::date)::int AS expected
      FROM ps LEFT JOIN lec ON lec.sid = ps.id LEFT JOIN win w ON w.p = ps.plan_id
      GROUP BY ps.plan_id, ps.type`),
    db.$queryRaw<LectureRow[]>(Prisma.sql`
      SELECT l."planId" AS plan_id, l.type::text AS type,
             count(*) FILTER (WHERE l.kind = 'EXTRA' AND l.status IN ('SCHEDULED','COMPLETED'))::int AS extra_scheduled,
             count(*) FILTER (WHERE l.kind = 'EXTRA' AND l.status = 'COMPLETED')::int AS extra_completed
      FROM lecture_session l WHERE l."planId" = ANY(${planIds}::uuid[]) GROUP BY l."planId", l.type`),
    db.$queryRaw<StatusRow[]>(Prisma.sql`
      SELECT l."planId" AS plan_id,
             count(*) FILTER (WHERE l.status = 'SCHEDULED' AND l.date >= ${today}::date)::int AS upcoming,
             count(*) FILTER (WHERE l.status = 'CANCELLED')::int AS cancelled,
             count(*) FILTER (WHERE l.status = 'NOT_CONDUCTED')::int AS not_conducted,
             count(*) FILTER (WHERE l.status = 'SCHEDULED' AND l.date < ${today}::date)::int AS overdue
      FROM lecture_session l WHERE l."planId" = ANY(${planIds}::uuid[]) GROUP BY l."planId"`),
  ]);

  const key = (t: string) => (t === "THEORY" ? "theory" : "practical");
  for (const r of required) {
    const t = (out.get(r.plan_id) as ProgressSummary)[key(r.type)];
    Object.assign(t, { required: r.required, scheduled: r.scheduled, completed: r.completed, cancelled: r.cancelled, expected: r.expected, pending: r.required - r.completed, unscheduled: r.required - r.scheduled });
  }
  for (const r of lectures) {
    const t = (out.get(r.plan_id) as ProgressSummary)[key(r.type)];
    t.extraScheduled = r.extra_scheduled;
    t.extraCompleted = r.extra_completed;
  }
  for (const r of statuses) {
    const p = out.get(r.plan_id) as ProgressSummary;
    p.records = { upcoming: r.upcoming, cancelled: r.cancelled, notConducted: r.not_conducted };
    p.overdueUnmarked = r.overdue;
  }
  for (const p of out.values()) {
    const total = {} as TypeProgress;
    for (const k of Object.keys(p.theory) as (keyof TypeProgress)[]) total[k] = p.theory[k] + p.practical[k];
    p.total = total;
  }
  return out;
}

/** Counts per week for the progress chart, from the database. Weeks start on Monday, as in `weekStart`. */
export async function loadWeeklyCounts(db: Db, planIds: string[]): Promise<{ week: string; metric: "planned" | "completed" | "extra" | "cancelled" | "rescheduled"; n: number }[]> {
  if (planIds.length === 0) return [];
  const rows = await db.$queryRaw<{ week: Date; metric: "planned" | "completed" | "extra" | "cancelled" | "rescheduled"; n: number }[]>(Prisma.sql`
    SELECT date_trunc('week', first_date)::date AS week, 'planned' AS metric, count(*)::int AS n
      FROM (SELECT min(l."originalDate") AS first_date FROM lecture_session l
            WHERE l.kind = 'BASELINE' AND l."plannedSessionId" IS NOT NULL AND l."planId" = ANY(${planIds}::uuid[]) GROUP BY l."plannedSessionId") f
      GROUP BY 1
    UNION ALL
    SELECT date_trunc('week', coalesce(l."actualDate", l.date))::date, CASE WHEN l.kind = 'EXTRA' THEN 'extra' ELSE 'completed' END, count(*)::int
      FROM lecture_session l WHERE l.status = 'COMPLETED' AND l."planId" = ANY(${planIds}::uuid[]) GROUP BY 1, 2
    UNION ALL
    SELECT date_trunc('week', l.date)::date, 'cancelled', count(*)::int
      FROM lecture_session l WHERE l.status IN ('CANCELLED','NOT_CONDUCTED') AND l."planId" = ANY(${planIds}::uuid[]) GROUP BY 1
    UNION ALL
    SELECT date_trunc('week', c."toDate")::date, 'rescheduled', count(*)::int
      FROM lecture_change c JOIN lecture_session l ON l.id = c."sessionId"
      WHERE c.action = 'RESCHEDULED' AND c."toDate" IS NOT NULL AND l."planId" = ANY(${planIds}::uuid[]) GROUP BY 1`);
  return rows.map((r) => ({ week: r.week.toISOString().slice(0, 10), metric: r.metric, n: r.n }));
}

/** Lays the weekly counts out over every week of the range, so quiet weeks appear as zeros. */
export function weeklyPoints(counts: { week: string; metric: "planned" | "completed" | "extra" | "cancelled" | "rescheduled"; n: number }[], range: { start: string; end: string }): WeekPoint[] {
  const points = new Map<string, WeekPoint>();
  const at = (date: string) => {
    const key = weekStart(date);
    let p = points.get(key);
    if (!p) points.set(key, (p = { weekStart: key, planned: 0, completed: 0, cancelled: 0, rescheduled: 0, extra: 0 }));
    return p;
  };
  for (let d = weekStart(range.start); d <= range.end; d = addDays(d, 7)) at(d);
  for (const c of counts) at(c.week)[c.metric] += c.n;
  return [...points.values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart));
}
