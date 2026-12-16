-- AlterTable
ALTER TABLE "lecture_plan_version_topic" ADD COLUMN     "teachingTopicId" UUID,
ADD COLUMN     "unitNumber" INTEGER,
ADD COLUMN     "unitTitle" TEXT;

-- AlterTable
ALTER TABLE "planned_lecture_session" ADD COLUMN     "topicId" UUID,
ADD COLUMN     "unitNumber" INTEGER,
ADD COLUMN     "unitTitle" TEXT;

-- CreateTable
CREATE TABLE "teaching_plan_module" (
    "id" UUID NOT NULL,
    "versionId" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,

    CONSTRAINT "teaching_plan_module_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "teaching_plan_submodule" (
    "id" UUID NOT NULL,
    "moduleId" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,

    CONSTRAINT "teaching_plan_submodule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "teaching_plan_topic" (
    "id" UUID NOT NULL,
    "versionId" UUID NOT NULL,
    "moduleId" UUID,
    "submoduleId" UUID,
    "sequence" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "type" "LectureType" NOT NULL,
    "lectureCount" INTEGER NOT NULL,
    "learningOutcomes" TEXT,
    "resources" TEXT,
    "breakdown" JSONB,

    CONSTRAINT "teaching_plan_topic_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "section_plan_topic" (
    "id" UUID NOT NULL,
    "planId" UUID NOT NULL,
    "sourceTopicId" UUID,
    "sequence" INTEGER NOT NULL,
    "moduleTitle" TEXT,
    "moduleSequence" INTEGER,
    "submoduleTitle" TEXT,
    "submoduleSequence" INTEGER,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "type" "LectureType" NOT NULL,
    "lectureCount" INTEGER NOT NULL,
    "learningOutcomes" TEXT,
    "resources" TEXT,
    "breakdown" JSONB,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "section_plan_topic_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "teaching_progress_record" (
    "id" UUID NOT NULL,
    "planId" UUID NOT NULL,
    "plannedSessionId" UUID NOT NULL,
    "topicId" UUID NOT NULL,
    "lectureId" UUID NOT NULL,
    "actualDate" DATE NOT NULL,
    "note" TEXT,
    "completedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voidedAt" TIMESTAMP(3),
    "voidedById" TEXT,
    "voidReason" TEXT,

    CONSTRAINT "teaching_progress_record_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "teaching_plan_module_versionId_sequence_key" ON "teaching_plan_module"("versionId", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "teaching_plan_submodule_moduleId_sequence_key" ON "teaching_plan_submodule"("moduleId", "sequence");

-- CreateIndex
CREATE INDEX "teaching_plan_topic_moduleId_idx" ON "teaching_plan_topic"("moduleId");

-- CreateIndex
CREATE INDEX "teaching_plan_topic_submoduleId_idx" ON "teaching_plan_topic"("submoduleId");

-- CreateIndex
CREATE UNIQUE INDEX "teaching_plan_topic_versionId_sequence_key" ON "teaching_plan_topic"("versionId", "sequence");

-- CreateIndex
CREATE INDEX "section_plan_topic_planId_sequence_idx" ON "section_plan_topic"("planId", "sequence");

-- CreateIndex
CREATE INDEX "teaching_progress_record_planId_idx" ON "teaching_progress_record"("planId");

-- CreateIndex
CREATE INDEX "teaching_progress_record_lectureId_idx" ON "teaching_progress_record"("lectureId");

-- CreateIndex
CREATE INDEX "teaching_progress_record_topicId_idx" ON "teaching_progress_record"("topicId");

-- CreateIndex
CREATE INDEX "teaching_progress_record_plannedSessionId_idx" ON "teaching_progress_record"("plannedSessionId");

-- CreateIndex
CREATE UNIQUE INDEX "lecture_plan_version_topic_teachingTopicId_unitNumber_key" ON "lecture_plan_version_topic"("teachingTopicId", "unitNumber");

-- CreateIndex
CREATE INDEX "planned_lecture_session_topicId_idx" ON "planned_lecture_session"("topicId");

-- AddForeignKey
ALTER TABLE "planned_lecture_session" ADD CONSTRAINT "planned_lecture_session_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "section_plan_topic"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lecture_plan_version_topic" ADD CONSTRAINT "lecture_plan_version_topic_teachingTopicId_fkey" FOREIGN KEY ("teachingTopicId") REFERENCES "teaching_plan_topic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teaching_plan_module" ADD CONSTRAINT "teaching_plan_module_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "lecture_plan_version"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teaching_plan_submodule" ADD CONSTRAINT "teaching_plan_submodule_moduleId_fkey" FOREIGN KEY ("moduleId") REFERENCES "teaching_plan_module"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teaching_plan_topic" ADD CONSTRAINT "teaching_plan_topic_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "lecture_plan_version"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teaching_plan_topic" ADD CONSTRAINT "teaching_plan_topic_moduleId_fkey" FOREIGN KEY ("moduleId") REFERENCES "teaching_plan_module"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teaching_plan_topic" ADD CONSTRAINT "teaching_plan_topic_submoduleId_fkey" FOREIGN KEY ("submoduleId") REFERENCES "teaching_plan_submodule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "section_plan_topic" ADD CONSTRAINT "section_plan_topic_planId_fkey" FOREIGN KEY ("planId") REFERENCES "subject_lecture_plan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teaching_progress_record" ADD CONSTRAINT "teaching_progress_record_planId_fkey" FOREIGN KEY ("planId") REFERENCES "subject_lecture_plan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teaching_progress_record" ADD CONSTRAINT "teaching_progress_record_plannedSessionId_fkey" FOREIGN KEY ("plannedSessionId") REFERENCES "planned_lecture_session"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teaching_progress_record" ADD CONSTRAINT "teaching_progress_record_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "section_plan_topic"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teaching_progress_record" ADD CONSTRAINT "teaching_progress_record_lectureId_fkey" FOREIGN KEY ("lectureId") REFERENCES "lecture_session"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- A lecture unit is counted once: at most one non-voided progress record per unit.
CREATE UNIQUE INDEX "teaching_progress_record_unit_active_key" ON "teaching_progress_record"("plannedSessionId") WHERE "voidedAt" IS NULL;

ALTER TABLE "teaching_plan_topic" ADD CONSTRAINT "teaching_plan_topic_lectureCount_check" CHECK ("lectureCount" >= 1);
ALTER TABLE "section_plan_topic" ADD CONSTRAINT "section_plan_topic_lectureCount_check" CHECK ("lectureCount" >= 0);
