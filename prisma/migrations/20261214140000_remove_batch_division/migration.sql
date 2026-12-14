-- School -> Department -> Program -> Section.
-- Each existing Batch + Division pair becomes one Section that belongs directly to its Program (the Section
-- keeps the Division's id, so every foreign key keeps pointing at the same logical record). The Batch's
-- admission year and expected end year move onto the Section. The Batch and Division tables, every batchId /
-- divisionId column and the BATCH threshold level are then removed.
--
-- Safety: the original structure is archived first in the `legacy_structure` schema (outside the Prisma
-- schema), which `prisma/rollbacks/20261214140000_remove_batch_division.sql` uses to restore it. Anything that
-- needed a judgement call is listed in `legacy_structure.needs_review`.

-- 0. Archive ---------------------------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS legacy_structure;
CREATE TABLE legacy_structure.batch AS SELECT * FROM public."batch";
ALTER TABLE legacy_structure.batch ALTER COLUMN "status" DROP DEFAULT, ALTER COLUMN "status" TYPE text USING "status"::text;
CREATE TABLE legacy_structure.division AS SELECT * FROM public."division";
CREATE TABLE legacy_structure.fk_map (
  table_name    text NOT NULL,
  row_id        text NOT NULL,
  batch_id      uuid,
  division_id   uuid,
  batch_text    text,
  division_text text
);
CREATE TABLE legacy_structure.needs_review (table_name text NOT NULL, row_id text NOT NULL, reason text NOT NULL);

INSERT INTO legacy_structure.fk_map SELECT 'student_profile', "userId", "batchId", "divisionId", "batch", "division" FROM "student_profile";
INSERT INTO legacy_structure.fk_map SELECT 'student_academic_mapping', "id"::text, "batchId", "divisionId", "batch", "division" FROM "student_academic_mapping";
INSERT INTO legacy_structure.fk_map SELECT 'attendance_session', "id"::text, "batchId", "divisionId", NULL, NULL FROM "attendance_session";
INSERT INTO legacy_structure.fk_map SELECT 'attendance_threshold', "id"::text, "batchId", NULL, NULL, NULL FROM "attendance_threshold";
INSERT INTO legacy_structure.fk_map SELECT 'examination', "id"::text, "batchId", NULL, "batch", NULL FROM "examination";
INSERT INTO legacy_structure.fk_map SELECT 'faculty_subject_assignment', "id"::text, "batchId", "divisionId", NULL, NULL FROM "faculty_subject_assignment";
INSERT INTO legacy_structure.fk_map SELECT 'subject_lecture_plan', "id"::text, "batchId", "divisionId", NULL, NULL FROM "subject_lecture_plan";
INSERT INTO legacy_structure.fk_map SELECT 'lecture_session', "id"::text, "batchId", "divisionId", NULL, NULL FROM "lecture_session";
INSERT INTO legacy_structure.fk_map SELECT 'subject_offering', "id"::text, "batchId", "divisionId", NULL, NULL FROM "subject_offering";
INSERT INTO legacy_structure.fk_map SELECT 'user_profile', "userId", NULL, NULL, "batch", "division" FROM "user_profile" WHERE "batch" IS NOT NULL OR "division" IS NOT NULL;

-- 1. Sections ---------------------------------------------------------------------------------------------
CREATE TYPE "SectionStatus" AS ENUM ('ACTIVE', 'COMPLETED');

CREATE TABLE "section" (
    "id" UUID NOT NULL,
    "programId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "admissionYear" INTEGER NOT NULL,
    "expectedGraduationYear" INTEGER,
    "status" "SectionStatus" NOT NULL DEFAULT 'ACTIVE',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "section_pkey" PRIMARY KEY ("id")
);

-- One section per Batch + Division pair, same id as the division. A label repeated inside one program and
-- admission year (two legacy batches of the same intake) gets a numeric suffix so the new unique key holds.
INSERT INTO "section" ("id", "programId", "name", "admissionYear", "expectedGraduationYear", "status", "isActive", "createdAt", "updatedAt")
SELECT d."id", b."programId",
       CASE WHEN r.rn > 1 THEN d."name" || '-' || r.rn ELSE d."name" END,
       b."admissionYear", b."expectedEndYear", b."status"::text::"SectionStatus", d."isActive" AND b."isActive",
       d."createdAt", d."updatedAt"
FROM "division" d
JOIN "batch" b ON b."id" = d."batchId"
JOIN (
  SELECT d2."id", row_number() OVER (PARTITION BY b2."programId", b2."admissionYear", d2."name" ORDER BY b2."createdAt", b2."name", d2."createdAt", d2."id") AS rn
  FROM "division" d2 JOIN "batch" b2 ON b2."id" = d2."batchId"
) r ON r."id" = d."id";

INSERT INTO legacy_structure.needs_review
SELECT 'section', s."id"::text, 'Section label repeated within its program and admission year; renamed to ' || s."name"
FROM "section" s JOIN "division" d ON d."id" = s."id" WHERE s."name" <> d."name";

-- Batches that have students or mapping history but no division: those records get a "General" section of
-- the batch's program and admission year, so they keep their program.
CREATE TEMP TABLE general_section ON COMMIT DROP AS
SELECT gen_random_uuid() AS id, g."batchId", g.rn
FROM (
  SELECT x."batchId", row_number() OVER (PARTITION BY b."programId", b."admissionYear" ORDER BY b."createdAt", b."id") AS rn
  FROM (
    SELECT DISTINCT "batchId" FROM (
      SELECT "batchId" FROM "student_profile" WHERE "divisionId" IS NULL AND "batchId" IS NOT NULL
      UNION ALL
      SELECT "batchId" FROM "student_academic_mapping" WHERE "divisionId" IS NULL AND "batchId" IS NOT NULL
    ) u
  ) x JOIN "batch" b ON b."id" = x."batchId"
) g;

INSERT INTO "section" ("id", "programId", "name", "admissionYear", "expectedGraduationYear", "status", "isActive", "createdAt", "updatedAt")
SELECT gs."id", b."programId", CASE WHEN gs.rn > 1 THEN 'General-' || gs.rn ELSE 'General' END,
       b."admissionYear", b."expectedEndYear", b."status"::text::"SectionStatus", b."isActive", now(), now()
FROM general_section gs JOIN "batch" b ON b."id" = gs."batchId";

INSERT INTO legacy_structure.needs_review
SELECT 'section', gs."id"::text, 'Created "General" section for students of a batch that had no division; move them to a real section'
FROM general_section gs;

-- 2. Student placement -----------------------------------------------------------------------------------
ALTER TABLE "student_profile" ADD COLUMN "sectionId" UUID;
UPDATE "student_profile" s SET "sectionId" = COALESCE(s."divisionId", (SELECT gs."id" FROM general_section gs WHERE gs."batchId" = s."batchId"));

ALTER TABLE "student_academic_mapping" ADD COLUMN "sectionId" UUID;
UPDATE "student_academic_mapping" m SET "sectionId" = COALESCE(m."divisionId", (SELECT gs."id" FROM general_section gs WHERE gs."batchId" = m."batchId"));

-- 3. Records that carried both batch and division now carry the section only ----------------------------
ALTER TABLE "attendance_session" ADD COLUMN "sectionId" UUID;
UPDATE "attendance_session" SET "sectionId" = "divisionId";
ALTER TABLE "attendance_session" ALTER COLUMN "sectionId" SET NOT NULL;

ALTER TABLE "faculty_subject_assignment" ADD COLUMN "sectionId" UUID;
UPDATE "faculty_subject_assignment" SET "sectionId" = "divisionId";
ALTER TABLE "faculty_subject_assignment" ALTER COLUMN "sectionId" SET NOT NULL;

ALTER TABLE "subject_lecture_plan" ADD COLUMN "sectionId" UUID;
UPDATE "subject_lecture_plan" SET "sectionId" = "divisionId";
ALTER TABLE "subject_lecture_plan" ALTER COLUMN "sectionId" SET NOT NULL;

ALTER TABLE "lecture_session" ADD COLUMN "sectionId" UUID;
UPDATE "lecture_session" SET "sectionId" = "divisionId";
ALTER TABLE "lecture_session" ALTER COLUMN "sectionId" SET NOT NULL;

-- 4. Subject offerings: program + admission year + section ------------------------------------------------
ALTER TABLE "subject_offering" ADD COLUMN "sectionId" UUID, ADD COLUMN "admissionYear" INTEGER;
UPDATE "subject_offering" o SET "sectionId" = o."divisionId" WHERE o."divisionId" IS NOT NULL;
UPDATE "subject_offering" o
SET "programId" = s."programId", "admissionYear" = s."admissionYear"
FROM "section" s WHERE s."id" = o."sectionId";
UPDATE "subject_offering" o
SET "programId" = COALESCE(o."programId", b."programId"), "admissionYear" = b."admissionYear"
FROM "batch" b WHERE b."id" = o."batchId" AND o."sectionId" IS NULL;
UPDATE "subject_offering"
SET "scopeKey" = concat_ws('|', "departmentId", COALESCE("programId"::text, '-'), "semester", COALESCE("admissionYear"::text, '-'),
                           COALESCE("sectionId"::text, '-'), COALESCE("academicYear", '-'));

-- 5. Attendance thresholds: BATCH level becomes PROGRAM level (+ optional admission year) ----------------
ALTER TYPE "AttendanceThresholdLevel" RENAME VALUE 'BATCH' TO 'PROGRAM';
ALTER TABLE "attendance_threshold" ADD COLUMN "programId" UUID, ADD COLUMN "admissionYear" INTEGER;
UPDATE "attendance_threshold" t SET "programId" = b."programId", "admissionYear" = b."admissionYear"
FROM "batch" b WHERE b."id" = t."batchId";

-- 6. Examinations: program + admission year ----------------------------------------------------------------
ALTER TABLE "examination" ADD COLUMN "programId" UUID, ADD COLUMN "admissionYear" INTEGER;
UPDATE "examination" e SET "programId" = b."programId", "admissionYear" = b."admissionYear"
FROM "batch" b WHERE b."id" = e."batchId";

-- Examinations that only had a free-text batch are attached to the department's "General" program; the
-- admission year is read from the text (or falls back to the start of the academic year) and flagged.
INSERT INTO "program" ("id", "departmentId", "code", "name", "description", "isActive", "createdAt", "updatedAt")
SELECT gen_random_uuid(), d."id", 'GENERAL', 'General Programme',
       'Created by the Batch/Division removal migration for records that had no program. Rename it or move the records.',
       true, now(), now()
FROM "department" d
WHERE EXISTS (SELECT 1 FROM "examination" e WHERE e."departmentId" = d."id" AND e."programId" IS NULL)
ON CONFLICT ("departmentId", "code") DO NOTHING;

INSERT INTO legacy_structure.needs_review
SELECT 'examination', e."id"::text, 'Examination had no linked batch ("' || e."batch" || '"); attached to the General program, check program and admission year'
FROM "examination" e WHERE e."programId" IS NULL;

UPDATE "examination" e
SET "programId" = p."id",
    "admissionYear" = COALESCE(substring(e."batch" from '\d{4}')::int, substring(e."academicYear" from '\d{4}')::int)
FROM "program" p
WHERE e."programId" IS NULL AND p."departmentId" = e."departmentId" AND p."code" = 'GENERAL';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "examination" WHERE "programId" IS NULL OR "admissionYear" IS NULL) THEN
    RAISE EXCEPTION 'remove batch/division: some examinations could not be mapped to a program and admission year';
  END IF;
  IF EXISTS (SELECT 1 FROM "student_profile" WHERE ("divisionId" IS NOT NULL OR "batchId" IS NOT NULL) AND "sectionId" IS NULL) THEN
    RAISE EXCEPTION 'remove batch/division: some students could not be mapped to a section';
  END IF;
END $$;

ALTER TABLE "examination" ALTER COLUMN "programId" SET NOT NULL, ALTER COLUMN "admissionYear" SET NOT NULL;

-- 7. Remove the obsolete columns, tables and enum (dropping a column also drops its FK and indexes) --------
ALTER TABLE "attendance_session" DROP COLUMN "batchId", DROP COLUMN "divisionId";
ALTER TABLE "attendance_threshold" DROP COLUMN "batchId";
ALTER TABLE "examination" DROP COLUMN "batch", DROP COLUMN "batchId";
ALTER TABLE "faculty_subject_assignment" DROP COLUMN "batchId", DROP COLUMN "divisionId";
ALTER TABLE "lecture_session" DROP COLUMN "batchId", DROP COLUMN "divisionId";
ALTER TABLE "student_academic_mapping" DROP COLUMN "batch", DROP COLUMN "batchId", DROP COLUMN "division", DROP COLUMN "divisionId";
ALTER TABLE "student_profile" DROP COLUMN "batch", DROP COLUMN "batchId", DROP COLUMN "division", DROP COLUMN "divisionId";
ALTER TABLE "subject_lecture_plan" DROP COLUMN "batchId", DROP COLUMN "divisionId";
ALTER TABLE "subject_offering" DROP COLUMN "batchId", DROP COLUMN "divisionId";
ALTER TABLE "user_profile" DROP COLUMN "batch", DROP COLUMN "division";

DROP TABLE "division";
DROP TABLE "batch";
DROP TYPE "BatchStatus";

-- 8. Constraints and indexes -------------------------------------------------------------------------------
CREATE INDEX "section_programId_isActive_idx" ON "section"("programId", "isActive");
CREATE UNIQUE INDEX "section_programId_admissionYear_name_key" ON "section"("programId", "admissionYear", "name");

CREATE INDEX "attendance_session_sectionId_semester_idx" ON "attendance_session"("sectionId", "semester");
CREATE UNIQUE INDEX "attendance_session_subjectId_sectionId_sessionDate_slot_key" ON "attendance_session"("subjectId", "sectionId", "sessionDate", "slot");
CREATE INDEX "attendance_threshold_programId_idx" ON "attendance_threshold"("programId");
CREATE INDEX "examination_departmentId_programId_admissionYear_semester_idx" ON "examination"("departmentId", "programId", "admissionYear", "semester");
CREATE UNIQUE INDEX "examination_programId_admissionYear_semester_academicYear_n_key" ON "examination"("programId", "admissionYear", "semester", "academicYear", "name");
CREATE UNIQUE INDEX "faculty_subject_assignment_facultyId_subjectId_sectionId_ac_key" ON "faculty_subject_assignment"("facultyId", "subjectId", "sectionId", "academicYear");
CREATE INDEX "lecture_session_sectionId_date_idx" ON "lecture_session"("sectionId", "date");
CREATE INDEX "lecture_session_subjectId_sectionId_semester_idx" ON "lecture_session"("subjectId", "sectionId", "semester");
CREATE INDEX "student_profile_sectionId_idx" ON "student_profile"("sectionId");
CREATE INDEX "subject_lecture_plan_sectionId_semester_idx" ON "subject_lecture_plan"("sectionId", "semester");
CREATE UNIQUE INDEX "subject_lecture_plan_subjectId_sectionId_academicYear_key" ON "subject_lecture_plan"("subjectId", "sectionId", "academicYear");
DROP INDEX IF EXISTS "subject_offering_programId_idx";
CREATE INDEX "subject_offering_programId_admissionYear_idx" ON "subject_offering"("programId", "admissionYear");
CREATE INDEX "subject_offering_sectionId_idx" ON "subject_offering"("sectionId");

ALTER TABLE "section" ADD CONSTRAINT "section_programId_fkey" FOREIGN KEY ("programId") REFERENCES "program"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "student_profile" ADD CONSTRAINT "student_profile_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "section"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "student_academic_mapping" ADD CONSTRAINT "student_academic_mapping_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "section"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "examination" ADD CONSTRAINT "examination_programId_fkey" FOREIGN KEY ("programId") REFERENCES "program"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "attendance_session" ADD CONSTRAINT "attendance_session_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "section"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "attendance_threshold" ADD CONSTRAINT "attendance_threshold_programId_fkey" FOREIGN KEY ("programId") REFERENCES "program"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "faculty_subject_assignment" ADD CONSTRAINT "faculty_subject_assignment_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "section"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "subject_lecture_plan" ADD CONSTRAINT "subject_lecture_plan_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "section"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "lecture_session" ADD CONSTRAINT "lecture_session_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "section"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "subject_offering" ADD CONSTRAINT "subject_offering_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "section"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
