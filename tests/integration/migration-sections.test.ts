import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Applies the real migrations to a scratch database, loads legacy Batch/Division data, runs the removal
// migration and its rollback, and checks that every record and relationship survives both ways.
const url = process.env.DATABASE_URL;
const MIGRATION = "20261214140000_remove_batch_division";
const root = join(__dirname, "../../prisma");
const scratch = `mig_${randomUUID().slice(0, 8)}`;

const id = () => randomUUID();
const S = id(), D1 = id(), D2 = id(), P1 = id(), P2 = id();
const B25 = id(), B26 = id(), B25X = id(), BGEN = id();
const A25 = id(), A26 = id(), B25_B = id(), A25X = id();
const SUB = id(), GS = id(), CAL = id(), SLOT = id();
const E_LINKED = id(), E_TEXT = id(), O_SECTION = id(), O_BATCH = id(), O_DEFAULT = id();
const SES25 = id(), SES26 = id(), ASG = id(), PLAN = id(), LEC = id(), T_BATCH = id(), T_DEPT = id(), MAP1 = id(), MAP3 = id();

const FIXTURE = `
INSERT INTO school (id, code, name, "updatedAt") VALUES ('${S}', 'ENG', 'Engineering', now());
INSERT INTO department (id, code, name, "schoolId", "updatedAt") VALUES ('${D1}', 'CSE', 'Computer Science', '${S}', now()), ('${D2}', 'MBA', 'Management', '${S}', now());
INSERT INTO program (id, "departmentId", code, name, "updatedAt") VALUES ('${P1}', '${D1}', 'BTECH', 'B.Tech CSE', now()), ('${P2}', '${D2}', 'GENERAL', 'General Programme', now());
INSERT INTO batch (id, "departmentId", "programId", name, "admissionYear", "expectedEndYear", "updatedAt") VALUES
  ('${B25}', '${D1}', '${P1}', '2025 - 2029 Batch', 2025, 2029, now()),
  ('${B26}', '${D1}', '${P1}', '2026 - 2030 Batch', 2026, 2030, now()),
  ('${B25X}', '${D1}', '${P1}', '2025 repeat batch', 2025, 2029, now()),
  ('${BGEN}', '${D2}', '${P2}', 'Batch 1', 2024, 2028, now());
INSERT INTO division (id, "batchId", name, "updatedAt") VALUES
  ('${A25}', '${B25}', 'A', now()), ('${A26}', '${B26}', 'A', now()), ('${B25_B}', '${B25}', 'B', now()), ('${A25X}', '${B25X}', 'A', now());
INSERT INTO "user" (id, name, email, "updatedAt") VALUES ('u1', 'U1', 'u1@x.edu', now()), ('u2', 'U2', 'u2@x.edu', now()), ('u3', 'U3', 'u3@x.edu', now()), ('u4', 'U4', 'u4@x.edu', now());
INSERT INTO user_profile ("userId", batch, division, "updatedAt") VALUES ('u1', '2025 intake', 'A', now());
INSERT INTO student_profile ("userId", "admissionNumber", "admissionYear", "batchId", "divisionId", batch, division, "updatedAt") VALUES
  ('u1', 'ADM1', 2025, '${B25}', '${A25}', '2025 - 2029 Batch', 'A', now()),
  ('u2', 'ADM2', 2026, '${B26}', '${A26}', NULL, NULL, now()),
  ('u3', 'ADM3', 2024, '${BGEN}', NULL, NULL, NULL, now()),
  ('u4', 'ADM4', 2023, NULL, NULL, '2023', 'Z', now());
INSERT INTO student_academic_mapping (id, "studentId", "batchId", "divisionId", batch, division) VALUES
  ('${MAP1}', 'u1', '${B25}', '${A25}', '2025 - 2029 Batch', 'A'), ('${MAP3}', 'u3', '${BGEN}', NULL, NULL, NULL);
INSERT INTO subject (id, "departmentId", code, name, credits, semester, "updatedAt") VALUES ('${SUB}', '${D1}', 'CS101', 'Programming', 4, 1, now());
INSERT INTO subject_offering (id, "subjectId", "departmentId", "programId", "batchId", "divisionId", semester, "academicYear", "scopeKey", "updatedAt") VALUES
  ('${O_SECTION}', '${SUB}', '${D1}', '${P1}', '${B25}', '${A25}', 1, '2025-26', 'legacy-1', now()),
  ('${O_BATCH}', '${SUB}', '${D1}', NULL, '${B26}', NULL, 1, NULL, 'legacy-2', now()),
  ('${O_DEFAULT}', '${SUB}', '${D1}', NULL, NULL, NULL, 1, NULL, 'legacy-3', now());
INSERT INTO attendance_session (id, "subjectId", "batchId", "divisionId", "sessionDate", "academicYear", semester, "createdById") VALUES
  ('${SES25}', '${SUB}', '${B25}', '${A25}', '2025-08-18', '2025-26', 1, 'u1'), ('${SES26}', '${SUB}', '${B26}', '${A26}', '2025-08-18', '2025-26', 1, 'u1');
INSERT INTO faculty_subject_assignment (id, "facultyId", "subjectId", "batchId", "divisionId", "academicYear", "createdById") VALUES ('${ASG}', 'u1', '${SUB}', '${B25}', '${A25}', '2025-26', 'u1');
INSERT INTO subject_lecture_plan (id, "subjectId", "batchId", "divisionId", semester, "academicYear", "facultyId", "createdById", "updatedAt") VALUES ('${PLAN}', '${SUB}', '${B25}', '${A25}', 1, '2025-26', 'u1', 'u1', now());
INSERT INTO semester_calendar (id, "departmentId", "academicYear", semester, "startDate", "endDate", "createdById", "updatedAt") VALUES ('${CAL}', '${D1}', '2025-26', 1, '2025-07-01', '2025-12-01', 'u1', now());
INSERT INTO academic_time_slot (id, "calendarId", number, "startMinutes", "endMinutes") VALUES ('${SLOT}', '${CAL}', 1, 540, 600);
INSERT INTO lecture_session (id, "calendarId", "subjectId", "batchId", "divisionId", semester, "academicYear", "facultyId", type, date, "originalDate", "slotId", "startMinutes", "endMinutes", "createdById", "updatedAt")
  VALUES ('${LEC}', '${CAL}', '${SUB}', '${B25}', '${A25}', 1, '2025-26', 'u1', 'THEORY', '2025-08-18', '2025-08-18', '${SLOT}', 540, 600, 'u1', now());
INSERT INTO attendance_threshold (id, level, "batchId", "departmentId", "minPercent", "createdById", "createdBy") VALUES
  ('${T_BATCH}', 'BATCH', '${B25}', NULL, 80, 'u1', 'U1'), ('${T_DEPT}', 'DEPARTMENT', NULL, '${D1}', 75, 'u1', 'U1');
INSERT INTO grading_scheme (id, code, name, "maxGradePoint", "goodStandingMinCgpa", "updatedAt") VALUES ('${GS}', 'GS', 'Scheme', 10, 5, now());
INSERT INTO examination (id, name, "academicYear", semester, "departmentId", batch, "batchId", "gradingSchemeId", "defaultMaxMarks") VALUES
  ('${E_LINKED}', 'End sem', '2025-26', 1, '${D1}', '2025 - 2029 Batch', '${B25}', '${GS}', 100),
  ('${E_TEXT}', 'Old exam', '2023-24', 1, '${D1}', '2023 batch', NULL, '${GS}', 100);
`;

const q = (c: Client, sql: string) => c.query(sql).then((r) => r.rows);
const schemaShape = async (c: Client) => ({
  columns: (await q(c, `SELECT table_name||'.'||column_name||':'||data_type||':'||is_nullable AS v FROM information_schema.columns WHERE table_schema='public' ORDER BY 1`)).map((r) => r.v),
  indexes: (await q(c, `SELECT indexname AS v FROM pg_indexes WHERE schemaname='public' ORDER BY 1`)).map((r) => r.v),
  constraints: (await q(c, `SELECT conname AS v FROM pg_constraint WHERE connamespace='public'::regnamespace ORDER BY 1`)).map((r) => r.v),
});

describe.skipIf(!url)("migration: Batch + Division -> Section", () => {
  let admin: Client;
  let db: Client;
  let before: Awaited<ReturnType<typeof schemaShape>>;

  beforeAll(async () => {
    admin = new Client({ connectionString: url });
    await admin.connect();
    await admin.query(`CREATE DATABASE ${scratch}`);
    const u = new URL(url as string);
    u.pathname = `/${scratch}`;
    db = new Client({ connectionString: u.toString() });
    await db.connect();
    const folders = readdirSync(join(root, "migrations")).filter((f) => /^\d/.test(f) && f < MIGRATION).sort();
    for (const f of folders) await db.query(readFileSync(join(root, "migrations", f, "migration.sql"), "utf8"));
    before = await schemaShape(db);
    await db.query(FIXTURE);
    await db.query(readFileSync(join(root, "migrations", MIGRATION, "migration.sql"), "utf8"));
  }, 120_000);

  afterAll(async () => {
    await db?.end();
    await admin?.query(`DROP DATABASE IF EXISTS ${scratch} WITH (FORCE)`);
    await admin?.end();
  });

  it("turns each Batch + Division pair into one Section with the same id, label and cohort years", async () => {
    const rows = await q(db, `SELECT id, "programId", name, "admissionYear", "expectedGraduationYear", "isActive" FROM section WHERE id IN ('${A25}','${A26}','${B25_B}','${A25X}') ORDER BY name, "admissionYear"`);
    expect(rows).toHaveLength(4);
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(byId[A25]).toMatchObject({ programId: P1, name: "A", admissionYear: 2025, expectedGraduationYear: 2029 });
    expect(byId[A26]).toMatchObject({ programId: P1, name: "A", admissionYear: 2026, expectedGraduationYear: 2030 });
    expect(byId[B25_B]).toMatchObject({ name: "B", admissionYear: 2025 });
    // a repeated label inside one program + admission year is renamed instead of merged, and reported
    expect(byId[A25X]).toMatchObject({ name: "A-2", admissionYear: 2025 });
    const review = await q(db, `SELECT table_name, row_id FROM legacy_structure.needs_review WHERE row_id = '${A25X}'`);
    expect(review).toHaveLength(1);
  });

  it("keeps students, including batch-only and free-text students", async () => {
    const rows = await q(db, `SELECT "userId", "sectionId" FROM student_profile ORDER BY "userId"`);
    const m = Object.fromEntries(rows.map((r) => [r.userId, r.sectionId]));
    expect(m.u1).toBe(A25);
    expect(m.u2).toBe(A26);
    expect(m.u4).toBeNull();
    const general = await q(db, `SELECT s.id, s.name, s."programId", s."admissionYear" FROM section s WHERE s.id = '${m.u3}'`);
    expect(general[0]).toMatchObject({ name: "General", programId: P2, admissionYear: 2024 });
    const flagged = await q(db, `SELECT 1 FROM legacy_structure.needs_review WHERE row_id = '${m.u3}'`);
    expect(flagged).toHaveLength(1);
    const maps = await q(db, `SELECT id, "sectionId" FROM student_academic_mapping`);
    expect(maps.find((r) => r.id === MAP1)?.sectionId).toBe(A25);
    expect(maps.find((r) => r.id === MAP3)?.sectionId).toBe(m.u3);
  });

  it("keeps sessions, assignments, plans, lectures, offerings, thresholds and exams attached to the same students", async () => {
    expect((await q(db, `SELECT id, "sectionId" FROM attendance_session ORDER BY "sectionId"`)).map((r) => r.sectionId).sort()).toEqual([A25, A26].sort());
    expect((await q(db, `SELECT "sectionId" FROM faculty_subject_assignment`))[0].sectionId).toBe(A25);
    expect((await q(db, `SELECT "sectionId" FROM subject_lecture_plan`))[0].sectionId).toBe(A25);
    expect((await q(db, `SELECT "sectionId" FROM lecture_session`))[0].sectionId).toBe(A25);

    const off = Object.fromEntries((await q(db, `SELECT id, "programId", "admissionYear", "sectionId", "scopeKey" FROM subject_offering`)).map((r) => [r.id, r]));
    expect(off[O_SECTION]).toMatchObject({ programId: P1, admissionYear: 2025, sectionId: A25 });
    expect(off[O_SECTION].scopeKey).toBe([D1, P1, 1, 2025, A25, "2025-26"].join("|"));
    expect(off[O_BATCH]).toMatchObject({ programId: P1, admissionYear: 2026, sectionId: null });
    expect(off[O_DEFAULT].scopeKey).toBe([D1, "-", 1, "-", "-", "-"].join("|"));

    const th = Object.fromEntries((await q(db, `SELECT id, level, "programId", "admissionYear" FROM attendance_threshold`)).map((r) => [r.id, r]));
    expect(th[T_BATCH]).toMatchObject({ level: "PROGRAM", programId: P1, admissionYear: 2025 });
    expect(th[T_DEPT].level).toBe("DEPARTMENT");

    const ex = Object.fromEntries((await q(db, `SELECT id, "programId", "admissionYear" FROM examination`)).map((r) => [r.id, r]));
    expect(ex[E_LINKED]).toMatchObject({ programId: P1, admissionYear: 2025 });
    expect(ex[E_TEXT].admissionYear).toBe(2023);
    const general = await q(db, `SELECT code FROM program WHERE id = '${ex[E_TEXT].programId}'`);
    expect(general[0].code).toBe("GENERAL");
    expect(await q(db, `SELECT 1 FROM legacy_structure.needs_review WHERE row_id = '${E_TEXT}'`)).toHaveLength(1);
  });

  it("removes the Batch and Division tables, columns, enum and BATCH level", async () => {
    expect(await q(db, `SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('batch','division')`)).toHaveLength(0);
    expect(await q(db, `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema='public' AND (column_name ILIKE '%batch%' OR column_name ILIKE '%division%')`)).toHaveLength(0);
    expect(await q(db, `SELECT typname FROM pg_type WHERE typname = 'BatchStatus'`)).toHaveLength(0);
    expect(await q(db, `SELECT unnest(enum_range(NULL::"AttendanceThresholdLevel"))::text AS v`)).toEqual([{ v: "INSTITUTION" }, { v: "DEPARTMENT" }, { v: "PROGRAM" }, { v: "SUBJECT" }]);
  });

  it("enforces section uniqueness per program and admission year in the database", async () => {
    await expect(db.query(`INSERT INTO section (id, "programId", name, "admissionYear", "updatedAt") VALUES ('${id()}', '${P1}', 'A', 2025, now())`)).rejects.toThrow(/section_programId_admissionYear_name_key/);
    await db.query(`INSERT INTO section (id, "programId", name, "admissionYear", "updatedAt") VALUES ('${id()}', '${P1}', 'A', 2027, now())`);
    await db.query(`INSERT INTO section (id, "programId", name, "admissionYear", "updatedAt") VALUES ('${id()}', '${P2}', 'A', 2025, now())`);
  });

  it("rolls back to the Batch/Division structure without losing records", async () => {
    const created = id();
    await db.query(`INSERT INTO section (id, "programId", name, "admissionYear", "updatedAt") VALUES ('${created}', '${P1}', 'C', 2027, now())`);
    await db.query(readFileSync(join(root, "rollbacks", `${MIGRATION}.sql`), "utf8"));

    const stu = Object.fromEntries((await q(db, `SELECT "userId", "batchId", "divisionId", batch, division FROM student_profile`)).map((r) => [r.userId, r]));
    expect(stu.u1).toMatchObject({ batchId: B25, divisionId: A25, batch: "2025 - 2029 Batch", division: "A" });
    expect(stu.u2).toMatchObject({ batchId: B26, divisionId: A26 });
    expect(stu.u3).toMatchObject({ batchId: BGEN, divisionId: null });
    expect(stu.u4).toMatchObject({ batchId: null, divisionId: null, batch: "2023", division: "Z" });

    const divs = Object.fromEntries((await q(db, `SELECT id, "batchId", name FROM division`)).map((r) => [r.id, r]));
    expect(divs[A25X]).toMatchObject({ batchId: B25X, name: "A" });
    expect(divs[created]).toBeDefined();
    // 4 original + 3 created after the migration; the migration-made "General" placeholder is gone
    expect(Object.keys(divs)).toHaveLength(7);

    expect((await q(db, `SELECT "batchId", "divisionId" FROM attendance_session WHERE id = '${SES26}'`))[0]).toEqual({ batchId: B26, divisionId: A26 });
    expect((await q(db, `SELECT "batchId", "divisionId" FROM lecture_session`))[0]).toEqual({ batchId: B25, divisionId: A25 });
    expect((await q(db, `SELECT "batchId", "divisionId" FROM faculty_subject_assignment`))[0]).toEqual({ batchId: B25, divisionId: A25 });
    expect((await q(db, `SELECT "batchId", "divisionId" FROM subject_lecture_plan`))[0]).toEqual({ batchId: B25, divisionId: A25 });
    expect((await q(db, `SELECT "batchId", "divisionId" FROM subject_offering WHERE id = '${O_BATCH}'`))[0]).toEqual({ batchId: B26, divisionId: null });
    expect((await q(db, `SELECT level, "batchId" FROM attendance_threshold WHERE id = '${T_BATCH}'`))[0]).toEqual({ level: "BATCH", batchId: B25 });
    expect((await q(db, `SELECT "batchId", batch FROM examination WHERE id = '${E_TEXT}'`))[0]).toEqual({ batchId: null, batch: "2023 batch" });
    expect((await q(db, `SELECT "batchId" FROM examination WHERE id = '${E_LINKED}'`))[0].batchId).toBe(B25);
    expect((await q(db, `SELECT batch, division FROM user_profile WHERE "userId" = 'u1'`))[0]).toEqual({ batch: "2025 intake", division: "A" });
  });

  it("restores the pre-migration table, column, index and constraint set", async () => {
    const after = await schemaShape(db);
    expect(after.columns).toEqual(before.columns);
    expect(after.indexes).toEqual(before.indexes);
    expect(after.constraints.filter((c) => !c.endsWith("_not_null"))).toEqual(before.constraints.filter((c) => !c.endsWith("_not_null")));
  });
});
