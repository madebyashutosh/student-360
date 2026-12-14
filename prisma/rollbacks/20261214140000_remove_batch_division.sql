-- Rollback of 20261214140000_remove_batch_division (restores School -> Department -> Program -> Batch -> Division).
-- Run it manually with psql against the same database BEFORE removing the migration folder, then run
-- `DELETE FROM _prisma_migrations WHERE migration_name = '20261214140000_remove_batch_division';`.
-- It needs the `legacy_structure` archive the migration created. Sections created after the migration get a
-- Division, and a Batch per (program, admission year); free-text columns are restored from the archive.
-- Program-wide attendance thresholds without an admission year are expanded into one BATCH row per batch.
-- Review `legacy_structure.needs_review` and keep the archive schema until the rollback is verified.

BEGIN;

CREATE TYPE "BatchStatus" AS ENUM ('ACTIVE', 'COMPLETED');

CREATE TABLE "batch" (
    "id" UUID NOT NULL,
    "departmentId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "admissionYear" INTEGER NOT NULL,
    "startYear" INTEGER,
    "expectedEndYear" INTEGER,
    "status" "BatchStatus" NOT NULL DEFAULT 'ACTIVE',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "programId" UUID NOT NULL,
    CONSTRAINT "batch_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "division" (
    "id" UUID NOT NULL,
    "batchId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "division_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "batch_departmentId_name_key" ON "batch"("departmentId", "name");
CREATE INDEX "batch_departmentId_isActive_idx" ON "batch"("departmentId", "isActive");
CREATE INDEX "batch_programId_admissionYear_idx" ON "batch"("programId", "admissionYear");
CREATE UNIQUE INDEX "division_batchId_name_key" ON "division"("batchId", "name");
ALTER TABLE "batch" ADD CONSTRAINT "batch_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "batch" ADD CONSTRAINT "batch_programId_fkey" FOREIGN KEY ("programId") REFERENCES "program"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "division" ADD CONSTRAINT "division_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "batch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 1. Original batches and divisions (original ids, labels and years).
INSERT INTO "batch" ("id", "departmentId", "name", "admissionYear", "startYear", "expectedEndYear", "status", "isActive", "createdAt", "updatedAt", "programId")
SELECT "id", "departmentId", "name", "admissionYear", "startYear", "expectedEndYear", "status"::text::"BatchStatus", "isActive", "createdAt", "updatedAt", "programId"
FROM legacy_structure.batch;
INSERT INTO "division" ("id", "batchId", "name", "isActive", "createdAt", "updatedAt")
SELECT "id", "batchId", "name", "isActive", "createdAt", "updatedAt" FROM legacy_structure.division;

-- 2. Sections created after the migration: one batch per (program, admission year), then a division each.
INSERT INTO "batch" ("id", "departmentId", "name", "admissionYear", "expectedEndYear", "isActive", "createdAt", "updatedAt", "programId")
SELECT gen_random_uuid(), p."departmentId", p."code" || ' ' || y."admissionYear" || ' (restored)', y."admissionYear", y."expectedGraduationYear", true, now(), now(), y."programId"
FROM (SELECT "programId", "admissionYear", max("expectedGraduationYear") AS "expectedGraduationYear" FROM "section" s
      WHERE NOT EXISTS (SELECT 1 FROM "division" d WHERE d."id" = s."id")
        AND NOT EXISTS (SELECT 1 FROM "batch" b WHERE b."programId" = s."programId" AND b."admissionYear" = s."admissionYear")
      GROUP BY "programId", "admissionYear") y
JOIN "program" p ON p."id" = y."programId";

INSERT INTO "division" ("id", "batchId", "name", "isActive", "createdAt", "updatedAt")
SELECT s."id",
       (SELECT b."id" FROM "batch" b WHERE b."programId" = s."programId" AND b."admissionYear" = s."admissionYear" ORDER BY b."createdAt", b."id" LIMIT 1),
       s."name", s."isActive" AND s."status" = 'ACTIVE', s."createdAt", s."updatedAt"
FROM "section" s WHERE NOT EXISTS (SELECT 1 FROM "division" d WHERE d."id" = s."id");

-- 3. Records that carried batch and division. The section wins unless it is a section the migration created
--    for batch-only students (those go back to the archived batch with no division).
CREATE TEMP TABLE general_ids ON COMMIT DROP AS
SELECT row_id::uuid AS id FROM legacy_structure.needs_review WHERE table_name = 'section' AND reason LIKE 'Created "General"%';

DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT * FROM (VALUES
    ('attendance_session', 'id', true), ('faculty_subject_assignment', 'id', true), ('subject_lecture_plan', 'id', true),
    ('lecture_session', 'id', true), ('student_academic_mapping', 'id', false), ('student_profile', '"userId"', false),
    ('subject_offering', 'id', false)) AS v(tbl, key, required)
  LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN "batchId" UUID, ADD COLUMN "divisionId" UUID', t.tbl);
    EXECUTE format('UPDATE %I x SET "divisionId" = x."sectionId", "batchId" = d."batchId" FROM "division" d WHERE d."id" = x."sectionId" AND (%L OR x."sectionId" NOT IN (SELECT id FROM general_ids))', t.tbl, t.required);
    EXECUTE format('UPDATE %I x SET "batchId" = m.batch_id, "divisionId" = m.division_id FROM legacy_structure.fk_map m WHERE m.table_name = %L AND m.row_id = x.%s::text AND x."batchId" IS NULL AND x."divisionId" IS NULL', t.tbl, t.tbl, t.key);
    EXECUTE format('ALTER TABLE %I DROP COLUMN "sectionId"', t.tbl);
    IF t.required THEN
      EXECUTE format('ALTER TABLE %I ALTER COLUMN "batchId" SET NOT NULL, ALTER COLUMN "divisionId" SET NOT NULL', t.tbl);
    END IF;
    IF t.tbl <> 'lecture_session' THEN
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY ("batchId") REFERENCES "batch"("id") ON DELETE RESTRICT ON UPDATE CASCADE', t.tbl, t.tbl || '_batchId_fkey');
    END IF;
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY ("divisionId") REFERENCES "division"("id") ON DELETE RESTRICT ON UPDATE CASCADE', t.tbl, t.tbl || '_divisionId_fkey');
  END LOOP;
END $$;

-- Placeholder "General" sections are not real divisions; drop the ones nothing references.
DELETE FROM "division" d WHERE d."id" IN (SELECT id FROM general_ids)
  AND NOT EXISTS (SELECT 1 FROM "student_profile" x WHERE x."divisionId" = d."id")
  AND NOT EXISTS (SELECT 1 FROM "student_academic_mapping" x WHERE x."divisionId" = d."id")
  AND NOT EXISTS (SELECT 1 FROM "subject_offering" x WHERE x."divisionId" = d."id")
  AND NOT EXISTS (SELECT 1 FROM "attendance_session" x WHERE x."divisionId" = d."id")
  AND NOT EXISTS (SELECT 1 FROM "faculty_subject_assignment" x WHERE x."divisionId" = d."id")
  AND NOT EXISTS (SELECT 1 FROM "subject_lecture_plan" x WHERE x."divisionId" = d."id")
  AND NOT EXISTS (SELECT 1 FROM "lecture_session" x WHERE x."divisionId" = d."id");

-- Offerings narrowed to a program and admission year only: back to that program's batch for the year.
UPDATE "subject_offering" o SET "batchId" = (SELECT b."id" FROM "batch" b WHERE b."programId" = o."programId" AND b."admissionYear" = o."admissionYear" ORDER BY b."createdAt", b."id" LIMIT 1)
WHERE o."batchId" IS NULL AND o."admissionYear" IS NOT NULL AND o."programId" IS NOT NULL;
ALTER TABLE "subject_offering" DROP COLUMN "admissionYear";
UPDATE "subject_offering" SET "scopeKey" = concat_ws('|', "departmentId", COALESCE("programId"::text, '-'), "semester", COALESCE("batchId"::text, '-'), COALESCE("divisionId"::text, '-'), COALESCE("academicYear", '-'));

ALTER TABLE "student_profile" ADD COLUMN "batch" TEXT, ADD COLUMN "division" TEXT;
ALTER TABLE "student_academic_mapping" ADD COLUMN "batch" TEXT, ADD COLUMN "division" TEXT;
UPDATE "student_profile" x SET "batch" = m.batch_text, "division" = m.division_text FROM legacy_structure.fk_map m WHERE m.table_name = 'student_profile' AND m.row_id = x."userId";
UPDATE "student_academic_mapping" x SET "batch" = m.batch_text, "division" = m.division_text FROM legacy_structure.fk_map m WHERE m.table_name = 'student_academic_mapping' AND m.row_id = x."id"::text;
ALTER TABLE "user_profile" ADD COLUMN "batch" TEXT, ADD COLUMN "division" TEXT;
UPDATE "user_profile" x SET "batch" = m.batch_text, "division" = m.division_text FROM legacy_structure.fk_map m WHERE m.table_name = 'user_profile' AND m.row_id = x."userId";

-- 4. Attendance thresholds: PROGRAM level back to BATCH.
ALTER TABLE "attendance_threshold" ADD COLUMN "batchId" UUID;
UPDATE "attendance_threshold" t SET "batchId" = m.batch_id FROM legacy_structure.fk_map m WHERE m.table_name = 'attendance_threshold' AND m.row_id = t."id"::text;
INSERT INTO "attendance_threshold" ("id", "level", "departmentId", "batchId", "subjectId", "minPercent", "effectiveFrom", "effectiveTo", "createdById", "createdBy", "note", "programId")
SELECT gen_random_uuid(), t."level", t."departmentId", b."id", t."subjectId", t."minPercent", t."effectiveFrom", t."effectiveTo", t."createdById", t."createdBy", t."note", t."programId"
FROM "attendance_threshold" t JOIN "batch" b ON b."programId" = t."programId" AND (t."admissionYear" IS NULL OR b."admissionYear" = t."admissionYear")
WHERE t."level" = 'PROGRAM' AND t."batchId" IS NULL;
DELETE FROM "attendance_threshold" WHERE "level" = 'PROGRAM' AND "batchId" IS NULL;
ALTER TYPE "AttendanceThresholdLevel" RENAME VALUE 'PROGRAM' TO 'BATCH';
ALTER TABLE "attendance_threshold" DROP COLUMN "programId", DROP COLUMN "admissionYear";
ALTER TABLE "attendance_threshold" ADD CONSTRAINT "attendance_threshold_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "batch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "attendance_threshold_batchId_idx" ON "attendance_threshold"("batchId");

-- 5. Examinations: program + admission year back to the batch (free text kept from the archive).
ALTER TABLE "examination" ADD COLUMN "batch" TEXT, ADD COLUMN "batchId" UUID;
UPDATE "examination" e SET "batchId" = m.batch_id, "batch" = m.batch_text FROM legacy_structure.fk_map m WHERE m.table_name = 'examination' AND m.row_id = e."id"::text;
UPDATE "examination" e SET "batchId" = b."id", "batch" = b."name"
FROM "batch" b WHERE e."batch" IS NULL AND b."programId" = e."programId" AND b."admissionYear" = e."admissionYear"
  AND b."id" = (SELECT b2."id" FROM "batch" b2 WHERE b2."programId" = e."programId" AND b2."admissionYear" = e."admissionYear" ORDER BY b2."createdAt", b2."id" LIMIT 1);
UPDATE "examination" SET "batch" = "admissionYear"::text WHERE "batch" IS NULL;
ALTER TABLE "examination" ALTER COLUMN "batch" SET NOT NULL, DROP COLUMN "programId", DROP COLUMN "admissionYear";
ALTER TABLE "examination" ADD CONSTRAINT "examination_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "batch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "examination_departmentId_batch_semester_academicYear_name_key" ON "examination"("departmentId", "batch", "semester", "academicYear", "name");
CREATE INDEX "examination_departmentId_batch_semester_idx" ON "examination"("departmentId", "batch", "semester");

-- 6. Indexes that referenced the section columns.
CREATE INDEX "attendance_session_batchId_divisionId_semester_idx" ON "attendance_session"("batchId", "divisionId", "semester");
CREATE UNIQUE INDEX "attendance_session_subjectId_divisionId_sessionDate_slot_key" ON "attendance_session"("subjectId", "divisionId", "sessionDate", "slot");
CREATE UNIQUE INDEX "faculty_subject_assignment_facultyId_subjectId_divisionId_a_key" ON "faculty_subject_assignment"("facultyId", "subjectId", "divisionId", "academicYear");
CREATE INDEX "lecture_session_divisionId_date_idx" ON "lecture_session"("divisionId", "date");
CREATE INDEX "lecture_session_subjectId_divisionId_semester_idx" ON "lecture_session"("subjectId", "divisionId", "semester");
CREATE INDEX "student_profile_batch_idx" ON "student_profile"("batch");
CREATE INDEX "student_profile_division_idx" ON "student_profile"("division");
CREATE INDEX "subject_lecture_plan_batchId_divisionId_semester_idx" ON "subject_lecture_plan"("batchId", "divisionId", "semester");
CREATE UNIQUE INDEX "subject_lecture_plan_subjectId_divisionId_academicYear_key" ON "subject_lecture_plan"("subjectId", "divisionId", "academicYear");
CREATE INDEX "subject_offering_batchId_idx" ON "subject_offering"("batchId");
CREATE INDEX "subject_offering_divisionId_idx" ON "subject_offering"("divisionId");
DROP INDEX IF EXISTS "subject_offering_programId_admissionYear_idx";
CREATE INDEX "subject_offering_programId_idx" ON "subject_offering"("programId");

-- 7. Drop the section model.
DROP TABLE "section";
DROP TYPE "SectionStatus";

COMMIT;
