-- CreateTable
CREATE TABLE "class_progress" (
    "id" UUID NOT NULL,
    "lectureId" UUID NOT NULL,
    "facultyId" TEXT NOT NULL,
    "actualDate" DATE NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT NOT NULL,

    CONSTRAINT "class_progress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "class_extra_coverage" (
    "id" UUID NOT NULL,
    "progressId" UUID NOT NULL,
    "topicName" TEXT NOT NULL,
    "subtopicName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT NOT NULL,
    "voidedAt" TIMESTAMP(3),
    "voidedById" TEXT,

    CONSTRAINT "class_extra_coverage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "class_progress_lectureId_key" ON "class_progress"("lectureId");

-- CreateIndex
CREATE INDEX "class_extra_coverage_progressId_idx" ON "class_extra_coverage"("progressId");

-- AddForeignKey
ALTER TABLE "class_progress" ADD CONSTRAINT "class_progress_lectureId_fkey" FOREIGN KEY ("lectureId") REFERENCES "lecture_session"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_extra_coverage" ADD CONSTRAINT "class_extra_coverage_progressId_fkey" FOREIGN KEY ("progressId") REFERENCES "class_progress"("id") ON DELETE CASCADE ON UPDATE CASCADE;
