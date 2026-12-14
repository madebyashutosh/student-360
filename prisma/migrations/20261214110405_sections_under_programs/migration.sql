-- Sections under programs: School -> Department -> Program -> Section.
-- Batch becomes the internal admission cohort of a program (program now required); Division is the Section.
-- Nothing is dropped or renamed, so every FK from students, attendance, offerings, lecture plans,
-- faculty assignments, marks and mapping history stays valid.

-- 1. Cohorts that predate programs get a per-department "General" program, so the mapping is
--    deterministic and never guesses a real program. Administrators may rename it. Idempotent.
INSERT INTO "program" ("id", "departmentId", "code", "name", "description", "isActive", "createdAt", "updatedAt")
SELECT gen_random_uuid(), d."id", 'GENERAL', 'General Programme',
       'Created by the sections migration for admission cohorts that had no program. Rename it or create real programs for new sections.',
       true, now(), now()
FROM "department" d
WHERE EXISTS (SELECT 1 FROM "batch" b WHERE b."departmentId" = d."id" AND b."programId" IS NULL)
ON CONFLICT ("departmentId", "code") DO NOTHING;

UPDATE "batch" b
SET "programId" = p."id"
FROM "program" p
WHERE b."programId" IS NULL AND p."departmentId" = b."departmentId" AND p."code" = 'GENERAL';

-- 2. Guard: refuse to continue if any cohort is still without a program.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "batch" WHERE "programId" IS NULL) THEN
    RAISE EXCEPTION 'sections migration: some admission cohorts could not be mapped to a program';
  END IF;
END $$;

-- DropIndex
DROP INDEX "batch_programId_idx";

-- AlterTable
ALTER TABLE "batch" ALTER COLUMN "programId" SET NOT NULL;

-- CreateIndex
CREATE INDEX "batch_programId_admissionYear_idx" ON "batch"("programId", "admissionYear");
