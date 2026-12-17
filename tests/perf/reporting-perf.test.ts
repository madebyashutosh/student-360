import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildFixture, installCountingClient, queryStats, type Fixture } from "./perf-fixture";

// Run with: PERF=1 PERF_SCALE=large npx vitest run tests/perf
const run = !!process.env.PERF && !!process.env.DATABASE_URL;
const SCALES = { small: { departments: 2, sectionsPerDept: 5, subjectsPerDept: 8, sessionsPerPlan: 20 }, large: { departments: 4, sectionsPerDept: 15, subjectsPerDept: 20, sessionsPerPlan: 40 } };

describe.skipIf(!run)("reporting performance", () => {
  let fx: Fixture;
  const db = run ? installCountingClient() : (null as never);
  beforeAll(async () => {
    const t = Date.now();
    fx = await buildFixture(db, SCALES[process.env.PERF_SCALE === "large" ? "large" : "small"]);
    console.log(`FIXTURE plans=${fx.plans} sessions=${fx.sessions} lectures=${fx.lectures} built in ${Date.now() - t}ms`);
  }, 600000);
  afterAll(async () => { await fx?.cleanup(); await db?.$disconnect(); }, 600000);

  /** Median of several runs after a warm-up; the query count and SQL time are those of the median run. */
  async function measure(label: string, fn: () => Promise<unknown>) {
    await fn();
    const runs: { wall: number; q: number; sql: number; top: string[] }[] = [];
    let out: unknown;
    for (let i = 0; i < 5; i++) {
      queryStats.reset();
      const t = performance.now();
      out = await fn();
      runs.push({ wall: Math.round(performance.now() - t), q: queryStats.count, sql: Math.round(queryStats.ms), top: [...queryStats.log].sort((a, b) => b.ms - a.ms).slice(0, 4).map((l) => `${Math.round(l.ms)}ms ${l.q}`) });
    }
    const m = runs.sort((a, b) => a.wall - b.wall)[2];
    console.log(`PERF ${label}: wall=${m.wall}ms (min ${runs[0].wall}, max ${runs[4].wall}) queries=${m.q} sqlTime=${m.sql}ms`);
    if (process.env.PERF_TRACE) for (const l of m.top) console.log(`   ${l}`);
    return out;
  }

  it("measures the reporting paths", async () => {
    const { getOverview, getProgressReport, getExtraClassReport, listHistoryPage } = await import("@/modules/academic-operations");
    const filter = { academicYear: fx.year, semester: 1 };
    const o = (await measure("overview admin (all departments)", () => getOverview(fx.admin, filter))) as Awaited<ReturnType<typeof getOverview>>;
    console.log(`RESULT plans=${o.totals.plans} required=${o.totals.required} completed=${o.totals.completed} extraScheduled=${o.totals.extraScheduled}`);
    await measure("overview coordinator (one department)", () => getOverview(fx.coordinator, filter));
    await measure("overview faculty (own plans)", () => getOverview(fx.faculty, filter));
    await measure("progress sections page 1", () => getProgressReport(fx.admin, filter, { page: 1 }));
    await measure("extra-class report", () => getExtraClassReport(fx.admin, filter));
    await measure("history page 1", () => listHistoryPage(fx.admin, {}, { page: 1 }));
    expect(o.totals.plans).toBe(fx.plans);
  }, 600000);
});
