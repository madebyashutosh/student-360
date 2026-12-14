-- CreateEnum
CREATE TYPE "SubjectCategory" AS ENUM ('THEORY', 'PRACTICAL', 'THEORY_PRACTICAL', 'PROJECT', 'ELECTIVE', 'OTHER');

-- CreateEnum
CREATE TYPE "OfferingStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "LecturePlanStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- AlterTable
ALTER TABLE "batch" ADD COLUMN     "programId" UUID;

-- AlterTable
ALTER TABLE "subject" ADD COLUMN     "category" "SubjectCategory" NOT NULL DEFAULT 'THEORY',
ADD COLUMN     "description" TEXT;

-- AlterTable
ALTER TABLE "subject_lecture_plan" ADD COLUMN     "versionId" UUID;

-- CreateTable
CREATE TABLE "program" (
    "id" UUID NOT NULL,
    "departmentId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "program_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subject_offering" (
    "id" UUID NOT NULL,
    "subjectId" UUID NOT NULL,
    "departmentId" UUID NOT NULL,
    "programId" UUID,
    "batchId" UUID,
    "divisionId" UUID,
    "semester" INTEGER NOT NULL,
    "academicYear" TEXT,
    "status" "OfferingStatus" NOT NULL DEFAULT 'ACTIVE',
    "scopeKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,
    "updatedById" TEXT,
    "archivedAt" TIMESTAMP(3),

    CONSTRAINT "subject_offering_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subject_prerequisite" (
    "subjectId" UUID NOT NULL,
    "prerequisiteId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subject_prerequisite_pkey" PRIMARY KEY ("subjectId","prerequisiteId")
);

-- CreateTable
CREATE TABLE "lecture_plan_version" (
    "id" UUID NOT NULL,
    "subjectId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "status" "LecturePlanStatus" NOT NULL DEFAULT 'DRAFT',
    "effectiveAcademicYear" TEXT,
    "changeSummary" TEXT,
    "basedOnVersionId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,
    "publishedAt" TIMESTAMP(3),
    "publishedById" TEXT,
    "archivedAt" TIMESTAMP(3),
    "archivedById" TEXT,

    CONSTRAINT "lecture_plan_version_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lecture_plan_version_topic" (
    "id" UUID NOT NULL,
    "versionId" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "type" "LectureType" NOT NULL,
    "topic" TEXT NOT NULL,
    "durationMinutes" INTEGER,

    CONSTRAINT "lecture_plan_version_topic_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "program_departmentId_code_key" ON "program"("departmentId", "code");

-- CreateIndex
CREATE INDEX "subject_offering_departmentId_semester_status_idx" ON "subject_offering"("departmentId", "semester", "status");

-- CreateIndex
CREATE INDEX "subject_offering_batchId_idx" ON "subject_offering"("batchId");

-- CreateIndex
CREATE INDEX "subject_offering_programId_idx" ON "subject_offering"("programId");

-- CreateIndex
CREATE INDEX "subject_offering_divisionId_idx" ON "subject_offering"("divisionId");

-- CreateIndex
CREATE UNIQUE INDEX "subject_offering_subjectId_scopeKey_key" ON "subject_offering"("subjectId", "scopeKey");

-- CreateIndex
CREATE INDEX "subject_prerequisite_prerequisiteId_idx" ON "subject_prerequisite"("prerequisiteId");

-- CreateIndex
CREATE INDEX "lecture_plan_version_subjectId_status_idx" ON "lecture_plan_version"("subjectId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "lecture_plan_version_subjectId_version_key" ON "lecture_plan_version"("subjectId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "lecture_plan_version_topic_versionId_sequence_key" ON "lecture_plan_version_topic"("versionId", "sequence");

-- CreateIndex
CREATE INDEX "batch_programId_idx" ON "batch"("programId");

-- CreateIndex
CREATE INDEX "subject_lecture_plan_versionId_idx" ON "subject_lecture_plan"("versionId");

-- AddForeignKey
ALTER TABLE "program" ADD CONSTRAINT "program_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batch" ADD CONSTRAINT "batch_programId_fkey" FOREIGN KEY ("programId") REFERENCES "program"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subject_lecture_plan" ADD CONSTRAINT "subject_lecture_plan_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "lecture_plan_version"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subject_offering" ADD CONSTRAINT "subject_offering_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subject_offering" ADD CONSTRAINT "subject_offering_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subject_offering" ADD CONSTRAINT "subject_offering_programId_fkey" FOREIGN KEY ("programId") REFERENCES "program"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subject_offering" ADD CONSTRAINT "subject_offering_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "batch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subject_offering" ADD CONSTRAINT "subject_offering_divisionId_fkey" FOREIGN KEY ("divisionId") REFERENCES "division"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subject_prerequisite" ADD CONSTRAINT "subject_prerequisite_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "subject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subject_prerequisite" ADD CONSTRAINT "subject_prerequisite_prerequisiteId_fkey" FOREIGN KEY ("prerequisiteId") REFERENCES "subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lecture_plan_version" ADD CONSTRAINT "lecture_plan_version_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lecture_plan_version" ADD CONSTRAINT "lecture_plan_version_basedOnVersionId_fkey" FOREIGN KEY ("basedOnVersionId") REFERENCES "lecture_plan_version"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lecture_plan_version_topic" ADD CONSTRAINT "lecture_plan_version_topic_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "lecture_plan_version"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- At most one published and one draft lecture plan version per subject (not expressible in Prisma).
CREATE UNIQUE INDEX "lecture_plan_version_one_published" ON "lecture_plan_version" ("subjectId") WHERE "status" = 'PUBLISHED';
CREATE UNIQUE INDEX "lecture_plan_version_one_draft" ON "lecture_plan_version" ("subjectId") WHERE "status" = 'DRAFT';

-- Backfill: every existing subject gets one offering for its department and semester (all batches, all years).
-- Subjects are never merged or renamed. scopeKey format: departmentId|programId|semester|batchId|divisionId|academicYear ('-' = all).
INSERT INTO "subject_offering" ("id", "subjectId", "departmentId", "semester", "status", "scopeKey", "createdAt", "updatedAt")
SELECT gen_random_uuid(), s."id", s."departmentId", s."semester",
       CASE WHEN s."isActive" THEN 'ACTIVE'::"OfferingStatus" ELSE 'ARCHIVED'::"OfferingStatus" END,
       s."departmentId"::text || '|-|' || s."semester"::text || '|-|-|-',
       CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "subject" s
ON CONFLICT ("subjectId", "scopeKey") DO NOTHING;
