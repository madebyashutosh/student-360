-- AlterTable
ALTER TABLE "section_plan_topic" ALTER COLUMN "lectureCount" DROP NOT NULL;

-- AlterTable
ALTER TABLE "teaching_plan_topic" ALTER COLUMN "lectureCount" DROP NOT NULL;

-- AlterTable
ALTER TABLE "teaching_progress_record" ADD COLUMN     "isFinal" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "subtopicId" UUID;

-- CreateTable
CREATE TABLE "teaching_plan_subtopic" (
    "id" UUID NOT NULL,
    "versionId" UUID NOT NULL,
    "topicId" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "type" "LectureType" NOT NULL,
    "plannedLecture" INTEGER NOT NULL,
    "estimatedMinutes" INTEGER,
    "reference" TEXT,
    "expectedSessions" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "teaching_plan_subtopic_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "section_plan_subtopic" (
    "id" UUID NOT NULL,
    "planId" UUID NOT NULL,
    "topicId" UUID NOT NULL,
    "sourceSubtopicId" UUID,
    "sequence" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "type" "LectureType" NOT NULL,
    "plannedSessionId" UUID,
    "estimatedMinutes" INTEGER,
    "reference" TEXT,
    "expectedSessions" INTEGER NOT NULL DEFAULT 1,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "section_plan_subtopic_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "teaching_plan_subtopic_versionId_plannedLecture_idx" ON "teaching_plan_subtopic"("versionId", "plannedLecture");

-- CreateIndex
CREATE UNIQUE INDEX "teaching_plan_subtopic_topicId_sequence_key" ON "teaching_plan_subtopic"("topicId", "sequence");

-- CreateIndex
CREATE INDEX "section_plan_subtopic_planId_idx" ON "section_plan_subtopic"("planId");

-- CreateIndex
CREATE INDEX "section_plan_subtopic_topicId_sequence_idx" ON "section_plan_subtopic"("topicId", "sequence");

-- CreateIndex
CREATE INDEX "section_plan_subtopic_plannedSessionId_idx" ON "section_plan_subtopic"("plannedSessionId");

-- CreateIndex
CREATE INDEX "teaching_progress_record_subtopicId_idx" ON "teaching_progress_record"("subtopicId");

-- AddForeignKey
ALTER TABLE "teaching_plan_subtopic" ADD CONSTRAINT "teaching_plan_subtopic_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "lecture_plan_version"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teaching_plan_subtopic" ADD CONSTRAINT "teaching_plan_subtopic_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "teaching_plan_topic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "section_plan_subtopic" ADD CONSTRAINT "section_plan_subtopic_planId_fkey" FOREIGN KEY ("planId") REFERENCES "subject_lecture_plan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "section_plan_subtopic" ADD CONSTRAINT "section_plan_subtopic_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "section_plan_topic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "section_plan_subtopic" ADD CONSTRAINT "section_plan_subtopic_plannedSessionId_fkey" FOREIGN KEY ("plannedSessionId") REFERENCES "planned_lecture_session"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teaching_progress_record" ADD CONSTRAINT "teaching_progress_record_subtopicId_fkey" FOREIGN KEY ("subtopicId") REFERENCES "section_plan_subtopic"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Data migration: module -> submodule -> topic (lecture units) becomes module -> topic -> subtopic.
-- Nothing is deleted or merged:
--  * a topic stays a topic (same id, name, description, order, type, outcomes, resources);
--  * every lecture unit of a topic becomes one subtopic planned for that unit's lecture;
--  * submodules stay in place as a read-only legacy label (topics keep their submoduleId);
--  * topics that sat outside any module are placed in a "General" module that is ordered first;
--  * section snapshots get one subtopic per planned lecture unit, linked to that planned session;
--  * every progress record is attached to the subtopic of the unit it recorded.

CREATE TEMP TABLE "_general_module" ("versionId" UUID PRIMARY KEY, "moduleId" UUID NOT NULL);
INSERT INTO "_general_module" ("versionId", "moduleId")
SELECT DISTINCT "versionId", gen_random_uuid() FROM "teaching_plan_topic" WHERE "moduleId" IS NULL;
INSERT INTO "teaching_plan_module" ("id", "versionId", "sequence", "title")
SELECT g."moduleId", g."versionId", 0, 'General' FROM "_general_module" g;
UPDATE "teaching_plan_topic" t SET "moduleId" = g."moduleId" FROM "_general_module" g
WHERE t."moduleId" IS NULL AND t."versionId" = g."versionId";
DROP TABLE "_general_module";

INSERT INTO "teaching_plan_subtopic" ("id", "versionId", "topicId", "sequence", "name", "type", "plannedLecture")
SELECT gen_random_uuid(), u."versionId", u."teachingTopicId", u."unitNumber",
  COALESCE(u."unitTitle", CASE WHEN t."lectureCount" > 1 THEN t."name" || ' (lecture ' || u."unitNumber" || '/' || t."lectureCount" || ')' ELSE t."name" END),
  u."type", u."sequence"
FROM "lecture_plan_version_topic" u JOIN "teaching_plan_topic" t ON t."id" = u."teachingTopicId"
WHERE u."unitNumber" IS NOT NULL;

INSERT INTO "section_plan_subtopic" ("id", "planId", "topicId", "sourceSubtopicId", "sequence", "name", "type", "plannedSessionId", "archivedAt")
SELECT gen_random_uuid(), s."planId", s."topicId",
  (SELECT sub."id" FROM "teaching_plan_subtopic" sub WHERE sub."topicId" = st."sourceTopicId" AND sub."sequence" = s."unitNumber"),
  ROW_NUMBER() OVER (PARTITION BY s."topicId" ORDER BY s."unitNumber", s."sequence"),
  COALESCE(s."unitTitle", CASE WHEN COUNT(*) OVER (PARTITION BY s."topicId") > 1 THEN st."name" || ' (lecture ' || s."unitNumber" || '/' || COUNT(*) OVER (PARTITION BY s."topicId") || ')' ELSE st."name" END),
  s."type", s."id", st."archivedAt"
FROM "planned_lecture_session" s JOIN "section_plan_topic" st ON st."id" = s."topicId";

UPDATE "teaching_progress_record" r SET "subtopicId" = sub."id"
FROM "section_plan_subtopic" sub WHERE sub."plannedSessionId" = r."plannedSessionId";

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "teaching_progress_record" WHERE "subtopicId" IS NULL) THEN
    RAISE EXCEPTION 'teaching progress records without a matching subtopic; migration aborted so no history is lost';
  END IF;
END $$;

ALTER TABLE "teaching_progress_record" ALTER COLUMN "subtopicId" SET NOT NULL;

-- A subtopic is complete once; several lectures may share one planned lecture, so the old per-lecture rule goes.
DROP INDEX "teaching_progress_record_unit_active_key";
CREATE UNIQUE INDEX "teaching_progress_record_subtopic_active_key" ON "teaching_progress_record"("subtopicId") WHERE "voidedAt" IS NULL AND "isFinal";

ALTER TABLE "teaching_plan_subtopic" ADD CONSTRAINT "teaching_plan_subtopic_plannedLecture_check" CHECK ("plannedLecture" >= 1);
ALTER TABLE "teaching_plan_subtopic" ADD CONSTRAINT "teaching_plan_subtopic_expectedSessions_check" CHECK ("expectedSessions" >= 1);
ALTER TABLE "section_plan_subtopic" ADD CONSTRAINT "section_plan_subtopic_expectedSessions_check" CHECK ("expectedSessions" >= 1);
