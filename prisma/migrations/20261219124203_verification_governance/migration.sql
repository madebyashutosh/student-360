-- CreateEnum
CREATE TYPE "RecordSource" AS ENUM ('OFFICIAL_STAFF', 'STUDENT_SUBMISSION', 'BULK_IMPORT', 'INSTITUTIONAL_INTEGRATION', 'SYSTEM_GENERATED');

-- AlterTable
ALTER TABLE "attendance_session" ADD COLUMN     "source" "RecordSource" NOT NULL DEFAULT 'OFFICIAL_STAFF';

-- AlterTable
ALTER TABLE "event_participation" ADD COLUMN     "source" "RecordSource" NOT NULL DEFAULT 'OFFICIAL_STAFF';

-- AlterTable
ALTER TABLE "placement_record" ADD COLUMN     "source" "RecordSource" NOT NULL DEFAULT 'OFFICIAL_STAFF';

-- AlterTable
ALTER TABLE "student_profile" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "source" "RecordSource" NOT NULL DEFAULT 'OFFICIAL_STAFF',
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "student_recognition" ADD COLUMN     "source" "RecordSource" NOT NULL DEFAULT 'OFFICIAL_STAFF';

-- AlterTable
ALTER TABLE "subject_result" ADD COLUMN     "source" "RecordSource" NOT NULL DEFAULT 'OFFICIAL_STAFF';

-- CreateIndex
CREATE INDEX "audit_log_targetType_createdAt_idx" ON "audit_log"("targetType", "createdAt");

-- Backfill provenance for rows that already carry evidence of how they were created. Everything else keeps the
-- OFFICIAL_STAFF default, which matches how those records could be created before provenance was tracked.
UPDATE "subject_result" SET "source" = 'BULK_IMPORT' WHERE "importId" IS NOT NULL;
