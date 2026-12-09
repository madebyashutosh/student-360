-- CreateEnum
CREATE TYPE "AttendanceStatus" AS ENUM ('PRESENT', 'LATE', 'ABSENT', 'EXCUSED');

-- CreateEnum
CREATE TYPE "AttendanceSessionStatus" AS ENUM ('OPEN', 'SUBMITTED');

-- CreateEnum
CREATE TYPE "AttendanceThresholdLevel" AS ENUM ('INSTITUTION', 'DEPARTMENT', 'BATCH', 'SUBJECT');

-- CreateTable
CREATE TABLE "attendance_session" (
    "id" UUID NOT NULL,
    "subjectId" UUID NOT NULL,
    "batchId" UUID NOT NULL,
    "divisionId" UUID NOT NULL,
    "semester" INTEGER NOT NULL,
    "academicYear" TEXT NOT NULL,
    "sessionDate" DATE NOT NULL,
    "slot" INTEGER NOT NULL DEFAULT 1,
    "topic" TEXT,
    "status" "AttendanceSessionStatus" NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "submittedById" TEXT,

    CONSTRAINT "attendance_session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance_record" (
    "id" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "studentId" TEXT NOT NULL,
    "status" "AttendanceStatus" NOT NULL,
    "markedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "markedById" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,

    CONSTRAINT "attendance_record_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance_correction" (
    "id" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "studentId" TEXT NOT NULL,
    "fromStatus" "AttendanceStatus",
    "toStatus" "AttendanceStatus" NOT NULL,
    "reason" TEXT NOT NULL,
    "correctedById" TEXT NOT NULL,
    "correctedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attendance_correction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance_threshold" (
    "id" UUID NOT NULL,
    "level" "AttendanceThresholdLevel" NOT NULL,
    "departmentId" UUID,
    "batchId" UUID,
    "subjectId" UUID,
    "minPercent" DECIMAL(5,2) NOT NULL,
    "effectiveFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "effectiveTo" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "note" TEXT,

    CONSTRAINT "attendance_threshold_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "faculty_subject_assignment" (
    "id" UUID NOT NULL,
    "facultyId" TEXT NOT NULL,
    "subjectId" UUID NOT NULL,
    "batchId" UUID NOT NULL,
    "divisionId" UUID NOT NULL,
    "academicYear" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT NOT NULL,

    CONSTRAINT "faculty_subject_assignment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "attendance_session_batchId_divisionId_semester_idx" ON "attendance_session"("batchId", "divisionId", "semester");

-- CreateIndex
CREATE INDEX "attendance_session_subjectId_semester_status_idx" ON "attendance_session"("subjectId", "semester", "status");

-- CreateIndex
CREATE INDEX "attendance_session_sessionDate_idx" ON "attendance_session"("sessionDate");

-- CreateIndex
CREATE UNIQUE INDEX "attendance_session_subjectId_divisionId_sessionDate_slot_key" ON "attendance_session"("subjectId", "divisionId", "sessionDate", "slot");

-- CreateIndex
CREATE INDEX "attendance_record_studentId_idx" ON "attendance_record"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "attendance_record_sessionId_studentId_key" ON "attendance_record"("sessionId", "studentId");

-- CreateIndex
CREATE INDEX "attendance_correction_sessionId_idx" ON "attendance_correction"("sessionId");

-- CreateIndex
CREATE INDEX "attendance_correction_studentId_createdAt_idx" ON "attendance_correction"("studentId", "createdAt");

-- CreateIndex
CREATE INDEX "attendance_threshold_level_effectiveTo_idx" ON "attendance_threshold"("level", "effectiveTo");

-- CreateIndex
CREATE INDEX "attendance_threshold_departmentId_idx" ON "attendance_threshold"("departmentId");

-- CreateIndex
CREATE INDEX "attendance_threshold_batchId_idx" ON "attendance_threshold"("batchId");

-- CreateIndex
CREATE INDEX "attendance_threshold_subjectId_idx" ON "attendance_threshold"("subjectId");

-- CreateIndex
CREATE INDEX "faculty_subject_assignment_facultyId_idx" ON "faculty_subject_assignment"("facultyId");

-- CreateIndex
CREATE INDEX "faculty_subject_assignment_subjectId_idx" ON "faculty_subject_assignment"("subjectId");

-- CreateIndex
CREATE UNIQUE INDEX "faculty_subject_assignment_facultyId_subjectId_divisionId_a_key" ON "faculty_subject_assignment"("facultyId", "subjectId", "divisionId", "academicYear");

-- AddForeignKey
ALTER TABLE "attendance_session" ADD CONSTRAINT "attendance_session_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_session" ADD CONSTRAINT "attendance_session_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "batch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_session" ADD CONSTRAINT "attendance_session_divisionId_fkey" FOREIGN KEY ("divisionId") REFERENCES "division"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_record" ADD CONSTRAINT "attendance_record_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "attendance_session"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_record" ADD CONSTRAINT "attendance_record_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "student_profile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_correction" ADD CONSTRAINT "attendance_correction_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "attendance_session"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_correction" ADD CONSTRAINT "attendance_correction_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "student_profile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_threshold" ADD CONSTRAINT "attendance_threshold_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_threshold" ADD CONSTRAINT "attendance_threshold_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "batch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_threshold" ADD CONSTRAINT "attendance_threshold_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "faculty_subject_assignment" ADD CONSTRAINT "faculty_subject_assignment_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "faculty_subject_assignment" ADD CONSTRAINT "faculty_subject_assignment_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "batch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "faculty_subject_assignment" ADD CONSTRAINT "faculty_subject_assignment_divisionId_fkey" FOREIGN KEY ("divisionId") REFERENCES "division"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
