import { assertSafeEnvironment, CURRENT_AY, DEMO_DOMAIN, DEMO_PASSWORD } from "./config";
import { buildStudents } from "./catalog";
import { seedAllocations, seedGrading, seedResults, seedSubjects } from "./academics";
import { seedThresholds } from "./attendance";
import { lockFinishedTerm, seedAlertConfigs, planTerm, seedPlanVersions, seedRevisedVersions, seedRooms } from "./academic-operations";
import { seedUserDates } from "./user-dates";
import { TeachingSimulation } from "./teaching-simulation";
import { TERMS, studyingIn } from "./timeline";
import { seedConduct } from "./conduct";
import { seedEvents } from "./events";
import { seedGovernance } from "./governance";
import { seedMentoring } from "./mentoring";
import { bootstrapAdmin, seedRoleChange, seedStaff, seedStudents } from "./people";
import { seedPlacements } from "./placements";
import { seedRecognition } from "./recognition";
import { resetDemo } from "./reset";
import { seedStructure } from "./structure";
import { failures, hashSeed, log, prisma, rng, stats, TODAY } from "./runtime";

const startedAt = Date.now();

async function seed() {
  const { ensureRegistry } = await import("@/modules/access");
  await ensureRegistry(); // module registry and role presets, exactly as the app does on first request

  log("Accounts and structure");
  const admin = await bootstrapAdmin();
  const structure = await seedStructure(admin);
  const students = buildStudents((seed) => rng(hashSeed(seed)));
  await seedStaff(admin, structure);
  await seedStudents(admin, structure, students);
  await seedRoleChange(admin);

  log("Academics");
  await seedGrading(admin);
  const subjectIds = await seedSubjects(admin, structure);
  await seedAllocations(admin, structure, students, subjectIds);
  await seedResults(structure, students);

  log("Academic operations and attendance");
  await seedThresholds(admin, structure);
  await seedAlertConfigs(admin, structure);
  const rooms = await seedRooms(admin, structure);
  await seedPlanVersions(admin, subjectIds);
  const simulation = new TeachingSimulation(admin, structure, students);
  for (const term of TERMS) {
    if (term.key === "2026-27/1") await seedRevisedVersions(admin, subjectIds);
    const context = await planTerm(admin, structure, subjectIds, rooms, term, studyingIn(term));
    await simulation.run(context);
    await lockFinishedTerm(admin, context);
    log(`  ${term.key}: taught up to ${term.end < TODAY ? "the end of the term" : term.start > TODAY ? "(not started)" : "today"} (${Math.round((Date.now() - startedAt) / 1000)}s)`);
  }

  log("Student development");
  await seedMentoring(admin, students);
  await seedEvents(students);
  await seedPlacements(students);
  await seedRecognition(structure, students);
  await seedConduct(students);

  log("Governance");
  await seedGovernance(admin);

  log("Account history");
  await seedUserDates();
}

function summary() {
  log("\nSummary (created / already present)");
  const rows = [...stats.entries()].sort(([a], [b]) => a.localeCompare(b));
  const width = Math.max(...rows.map(([k]) => k.length));
  for (const [key, v] of rows) log(`  ${key.padEnd(width)}  ${String(v.created).padStart(6)} / ${String(v.existing).padStart(6)}`);
  if (failures.length) {
    log(`\n${failures.length} step(s) failed and were skipped (re-run to retry):`);
    for (const f of failures.slice(0, 40)) log(`  - ${f}`);
  }
  log(`\nDemo accounts: *@${DEMO_DOMAIN}   password: ${DEMO_PASSWORD}   (academic year ${CURRENT_AY})`);
  log(`Done in ${Math.round((Date.now() - startedAt) / 1000)}s. See docs/demo-environment.md and docs/demo-accounts.md.`);
}

async function main() {
  assertSafeEnvironment();
  const reset = process.argv.includes("--reset");
  if (reset) {
    if (!process.argv.includes("--yes")) throw new Error("Pass --yes to confirm removing demo data (only demo-marked data is removed).");
    log("Removing demo data");
    await resetDemo();
    return;
  }
  await seed();
  summary();
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
