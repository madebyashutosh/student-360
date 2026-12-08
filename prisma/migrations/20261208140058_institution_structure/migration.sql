-- CreateEnum
CREATE TYPE "BatchStatus" AS ENUM ('ACTIVE', 'COMPLETED');

-- DropForeignKey
ALTER TABLE "department" DROP CONSTRAINT "department_schoolId_fkey";

-- AlterTable
ALTER TABLE "department" ADD COLUMN     "description" TEXT,
ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "examination" ADD COLUMN     "batchId" UUID;

-- AlterTable
ALTER TABLE "school" ADD COLUMN     "description" TEXT,
ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "student_academic_mapping" ADD COLUMN     "batchId" UUID,
ADD COLUMN     "divisionId" UUID;

-- AlterTable
ALTER TABLE "student_profile" ADD COLUMN     "batchId" UUID,
ADD COLUMN     "divisionId" UUID;

-- CreateTable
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

    CONSTRAINT "batch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "division" (
    "id" UUID NOT NULL,
    "batchId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "division_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "semester" (
    "id" UUID NOT NULL,
    "departmentId" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "semester_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "batch_departmentId_isActive_idx" ON "batch"("departmentId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "batch_departmentId_name_key" ON "batch"("departmentId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "division_batchId_name_key" ON "division"("batchId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "semester_departmentId_number_key" ON "semester"("departmentId", "number");

-- AddForeignKey
ALTER TABLE "student_academic_mapping" ADD CONSTRAINT "student_academic_mapping_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "batch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_academic_mapping" ADD CONSTRAINT "student_academic_mapping_divisionId_fkey" FOREIGN KEY ("divisionId") REFERENCES "division"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination" ADD CONSTRAINT "examination_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "batch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batch" ADD CONSTRAINT "batch_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "division" ADD CONSTRAINT "division_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "batch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "semester" ADD CONSTRAINT "semester_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_profile" ADD CONSTRAINT "student_profile_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "batch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_profile" ADD CONSTRAINT "student_profile_divisionId_fkey" FOREIGN KEY ("divisionId") REFERENCES "division"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "department" ADD CONSTRAINT "department_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "school"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Data migration: turn the free-text batch / division / semester values already
-- stored on students, mappings and examinations into configured entities, then
-- link the rows to them. Additive and idempotent in effect: no row or column is
-- dropped, the original text columns stay as label snapshots, and students whose
-- department is unknown keep their text values with no link (batchId stays NULL).
-- ---------------------------------------------------------------------------

-- Batches: one per (department, name) seen anywhere.
WITH seen AS (
  SELECT up."departmentId" AS dept, sp."batch" AS name, sp."admissionYear" AS yr
    FROM "student_profile" sp JOIN "user_profile" up ON up."userId" = sp."userId"
   WHERE up."departmentId" IS NOT NULL AND sp."batch" IS NOT NULL AND btrim(sp."batch") <> ''
  UNION ALL
  SELECT "departmentId", "batch", NULL FROM "examination" WHERE btrim("batch") <> ''
  UNION ALL
  SELECT "departmentId", "batch", NULL FROM "student_academic_mapping"
   WHERE "departmentId" IS NOT NULL AND "batch" IS NOT NULL AND btrim("batch") <> ''
)
INSERT INTO "batch" ("id", "departmentId", "name", "admissionYear", "updatedAt")
SELECT gen_random_uuid(), dept, name,
       COALESCE(MIN(yr), NULLIF(substring(name from '\d{4}'), '')::int, EXTRACT(YEAR FROM now())::int),
       CURRENT_TIMESTAMP
  FROM seen
 GROUP BY dept, name
ON CONFLICT ("departmentId", "name") DO NOTHING;

-- Divisions: one per (batch, name).
WITH seen AS (
  SELECT b."id" AS batch_id, sp."division" AS name
    FROM "student_profile" sp
    JOIN "user_profile" up ON up."userId" = sp."userId"
    JOIN "batch" b ON b."departmentId" = up."departmentId" AND b."name" = sp."batch"
   WHERE sp."division" IS NOT NULL AND btrim(sp."division") <> ''
  UNION
  SELECT b."id", m."division"
    FROM "student_academic_mapping" m
    JOIN "batch" b ON b."departmentId" = m."departmentId" AND b."name" = m."batch"
   WHERE m."division" IS NOT NULL AND btrim(m."division") <> ''
)
INSERT INTO "division" ("id", "batchId", "name", "updatedAt")
SELECT gen_random_uuid(), batch_id, name, CURRENT_TIMESTAMP FROM seen
ON CONFLICT ("batchId", "name") DO NOTHING;

-- Semesters: every number from 1 up to the highest in use, per department.
WITH used AS (
  SELECT up."departmentId" AS dept, sp."semester" AS n
    FROM "student_profile" sp JOIN "user_profile" up ON up."userId" = sp."userId"
   WHERE up."departmentId" IS NOT NULL AND sp."semester" IS NOT NULL
  UNION ALL SELECT "departmentId", "semester" FROM "subject"
  UNION ALL SELECT "departmentId", "semester" FROM "examination"
  UNION ALL SELECT "departmentId", "semester" FROM "student_academic_mapping"
   WHERE "departmentId" IS NOT NULL AND "semester" IS NOT NULL
), top AS (
  SELECT dept, MAX(n) AS max_n FROM used WHERE n >= 1 GROUP BY dept
)
INSERT INTO "semester" ("id", "departmentId", "number", "name", "updatedAt")
SELECT gen_random_uuid(), top.dept, g.n, 'Semester ' || g.n, CURRENT_TIMESTAMP
  FROM top CROSS JOIN LATERAL generate_series(1, top.max_n) AS g(n)
ON CONFLICT ("departmentId", "number") DO NOTHING;

-- Link existing rows to the entities created above.
UPDATE "student_profile" sp SET "batchId" = b."id"
  FROM "user_profile" up, "batch" b
 WHERE up."userId" = sp."userId" AND b."departmentId" = up."departmentId" AND b."name" = sp."batch";

UPDATE "student_profile" sp SET "divisionId" = d."id"
  FROM "division" d
 WHERE sp."batchId" = d."batchId" AND d."name" = sp."division";

UPDATE "student_academic_mapping" m SET "batchId" = b."id"
  FROM "batch" b
 WHERE b."departmentId" = m."departmentId" AND b."name" = m."batch";

UPDATE "student_academic_mapping" m SET "divisionId" = d."id"
  FROM "division" d
 WHERE m."batchId" = d."batchId" AND d."name" = m."division";

UPDATE "examination" e SET "batchId" = b."id"
  FROM "batch" b
 WHERE b."departmentId" = e."departmentId" AND b."name" = e."batch";
