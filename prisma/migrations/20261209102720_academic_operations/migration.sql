-- CreateEnum
CREATE TYPE "LectureType" AS ENUM ('THEORY', 'PRACTICAL');

-- CreateEnum
CREATE TYPE "SlotKind" AS ENUM ('LECTURE', 'BREAK', 'LUNCH');

-- CreateEnum
CREATE TYPE "SlotPattern" AS ENUM ('ANY', 'THEORY', 'PRACTICAL');

-- CreateEnum
CREATE TYPE "HolidayKind" AS ENUM ('HOLIDAY', 'VACATION', 'NON_WORKING');

-- CreateEnum
CREATE TYPE "RoomKind" AS ENUM ('CLASSROOM', 'LAB');

-- CreateEnum
CREATE TYPE "GenerationStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'DISCARDED');

-- CreateEnum
CREATE TYPE "LectureKind" AS ENUM ('BASELINE', 'EXTRA');

-- CreateEnum
CREATE TYPE "LectureStatus" AS ENUM ('SCHEDULED', 'COMPLETED', 'CANCELLED', 'NOT_CONDUCTED');

-- CreateEnum
CREATE TYPE "LectureChangeAction" AS ENUM ('CREATED', 'RESCHEDULED', 'CANCELLED', 'REASSIGNED', 'COMPLETED', 'STATUS_CHANGED', 'CONVERTED', 'ISSUE_REPORTED');

-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'ACADEMIC_COORDINATOR';

-- CreateTable
CREATE TABLE "academic_room" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "RoomKind" NOT NULL,
    "departmentId" UUID,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "academic_room_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "semester_calendar" (
    "id" UUID NOT NULL,
    "departmentId" UUID NOT NULL,
    "academicYear" TEXT NOT NULL,
    "semester" INTEGER NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "workingDays" INTEGER[],
    "lectureMinutes" INTEGER NOT NULL DEFAULT 60,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT,

    CONSTRAINT "semester_calendar_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "academic_time_slot" (
    "id" UUID NOT NULL,
    "calendarId" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "label" TEXT,
    "kind" "SlotKind" NOT NULL DEFAULT 'LECTURE',
    "startMinutes" INTEGER NOT NULL,
    "endMinutes" INTEGER NOT NULL,

    CONSTRAINT "academic_time_slot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "semester_weekly_schedule" (
    "id" UUID NOT NULL,
    "calendarId" UUID NOT NULL,
    "weekday" INTEGER NOT NULL,
    "slotId" UUID NOT NULL,
    "pattern" "SlotPattern" NOT NULL DEFAULT 'ANY',

    CONSTRAINT "semester_weekly_schedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "academic_holiday" (
    "id" UUID NOT NULL,
    "calendarId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "HolidayKind" NOT NULL DEFAULT 'HOLIDAY',
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,

    CONSTRAINT "academic_holiday_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subject_lecture_plan" (
    "id" UUID NOT NULL,
    "subjectId" UUID NOT NULL,
    "batchId" UUID NOT NULL,
    "divisionId" UUID NOT NULL,
    "academicYear" TEXT NOT NULL,
    "semester" INTEGER NOT NULL,
    "facultyId" TEXT NOT NULL,
    "theoryRoomId" UUID,
    "practicalRoomId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT,

    CONSTRAINT "subject_lecture_plan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "planned_lecture_session" (
    "id" UUID NOT NULL,
    "planId" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "type" "LectureType" NOT NULL,
    "topic" TEXT NOT NULL,
    "durationMinutes" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "planned_lecture_session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "timetable_generation" (
    "id" UUID NOT NULL,
    "calendarId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "status" "GenerationStatus" NOT NULL DEFAULT 'DRAFT',
    "params" JSONB NOT NULL,
    "report" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "publishedById" TEXT,

    CONSTRAINT "timetable_generation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "timetable_entry" (
    "id" UUID NOT NULL,
    "generationId" UUID NOT NULL,
    "plannedSessionId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "slotId" UUID NOT NULL,
    "roomId" UUID,

    CONSTRAINT "timetable_entry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lecture_session" (
    "id" UUID NOT NULL,
    "kind" "LectureKind" NOT NULL DEFAULT 'BASELINE',
    "plannedSessionId" UUID,
    "planId" UUID,
    "calendarId" UUID NOT NULL,
    "generationId" UUID,
    "subjectId" UUID NOT NULL,
    "batchId" UUID NOT NULL,
    "divisionId" UUID NOT NULL,
    "semester" INTEGER NOT NULL,
    "academicYear" TEXT NOT NULL,
    "facultyId" TEXT NOT NULL,
    "type" "LectureType" NOT NULL,
    "topic" TEXT,
    "date" DATE NOT NULL,
    "slotId" UUID NOT NULL,
    "startMinutes" INTEGER NOT NULL,
    "endMinutes" INTEGER NOT NULL,
    "roomId" UUID,
    "status" "LectureStatus" NOT NULL DEFAULT 'SCHEDULED',
    "originalDate" DATE NOT NULL,
    "rescheduleCount" INTEGER NOT NULL DEFAULT 0,
    "extraReason" TEXT,
    "issueReport" TEXT,
    "completedAt" TIMESTAMP(3),
    "completedById" TEXT,
    "actualDate" DATE,
    "actualTopic" TEXT,
    "remarks" TEXT,
    "facultyConfirmed" BOOLEAN NOT NULL DEFAULT false,
    "attendanceSessionId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lecture_session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lecture_change" (
    "id" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "action" "LectureChangeAction" NOT NULL,
    "fromDate" DATE,
    "fromStart" INTEGER,
    "fromEnd" INTEGER,
    "fromRoom" TEXT,
    "fromFacultyId" TEXT,
    "fromStatus" "LectureStatus",
    "toDate" DATE,
    "toStart" INTEGER,
    "toEnd" INTEGER,
    "toRoom" TEXT,
    "toFacultyId" TEXT,
    "toStatus" "LectureStatus",
    "reason" TEXT,
    "actorId" TEXT NOT NULL,
    "actorLabel" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lecture_change_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "academic_alert_config" (
    "id" UUID NOT NULL,
    "departmentId" UUID,
    "attentionBehindPercent" DECIMAL(5,2) NOT NULL,
    "criticalBehindPercent" DECIMAL(5,2) NOT NULL,
    "criticalCancellations" INTEGER NOT NULL,
    "attendanceMarginPercent" DECIMAL(5,2) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,

    CONSTRAINT "academic_alert_config_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "academic_room_code_key" ON "academic_room"("code");

-- CreateIndex
CREATE INDEX "academic_room_departmentId_isActive_idx" ON "academic_room"("departmentId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "semester_calendar_departmentId_academicYear_semester_key" ON "semester_calendar"("departmentId", "academicYear", "semester");

-- CreateIndex
CREATE UNIQUE INDEX "academic_time_slot_calendarId_number_key" ON "academic_time_slot"("calendarId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "semester_weekly_schedule_calendarId_weekday_slotId_key" ON "semester_weekly_schedule"("calendarId", "weekday", "slotId");

-- CreateIndex
CREATE INDEX "academic_holiday_calendarId_startDate_idx" ON "academic_holiday"("calendarId", "startDate");

-- CreateIndex
CREATE INDEX "subject_lecture_plan_batchId_divisionId_semester_idx" ON "subject_lecture_plan"("batchId", "divisionId", "semester");

-- CreateIndex
CREATE INDEX "subject_lecture_plan_facultyId_idx" ON "subject_lecture_plan"("facultyId");

-- CreateIndex
CREATE UNIQUE INDEX "subject_lecture_plan_subjectId_divisionId_academicYear_key" ON "subject_lecture_plan"("subjectId", "divisionId", "academicYear");

-- CreateIndex
CREATE INDEX "planned_lecture_session_planId_sequence_idx" ON "planned_lecture_session"("planId", "sequence");

-- CreateIndex
CREATE INDEX "timetable_generation_calendarId_status_idx" ON "timetable_generation"("calendarId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "timetable_generation_calendarId_version_key" ON "timetable_generation"("calendarId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "timetable_entry_generationId_plannedSessionId_key" ON "timetable_entry"("generationId", "plannedSessionId");

-- CreateIndex
CREATE INDEX "lecture_session_calendarId_date_idx" ON "lecture_session"("calendarId", "date");

-- CreateIndex
CREATE INDEX "lecture_session_facultyId_date_idx" ON "lecture_session"("facultyId", "date");

-- CreateIndex
CREATE INDEX "lecture_session_divisionId_date_idx" ON "lecture_session"("divisionId", "date");

-- CreateIndex
CREATE INDEX "lecture_session_roomId_date_idx" ON "lecture_session"("roomId", "date");

-- CreateIndex
CREATE INDEX "lecture_session_subjectId_divisionId_semester_idx" ON "lecture_session"("subjectId", "divisionId", "semester");

-- CreateIndex
CREATE INDEX "lecture_session_plannedSessionId_status_idx" ON "lecture_session"("plannedSessionId", "status");

-- CreateIndex
CREATE INDEX "lecture_session_planId_status_idx" ON "lecture_session"("planId", "status");

-- CreateIndex
CREATE INDEX "lecture_change_sessionId_createdAt_idx" ON "lecture_change"("sessionId", "createdAt");

-- CreateIndex
CREATE INDEX "lecture_change_createdAt_idx" ON "lecture_change"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "academic_alert_config_departmentId_key" ON "academic_alert_config"("departmentId");

-- AddForeignKey
ALTER TABLE "academic_room" ADD CONSTRAINT "academic_room_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "semester_calendar" ADD CONSTRAINT "semester_calendar_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "academic_time_slot" ADD CONSTRAINT "academic_time_slot_calendarId_fkey" FOREIGN KEY ("calendarId") REFERENCES "semester_calendar"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "semester_weekly_schedule" ADD CONSTRAINT "semester_weekly_schedule_calendarId_fkey" FOREIGN KEY ("calendarId") REFERENCES "semester_calendar"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "semester_weekly_schedule" ADD CONSTRAINT "semester_weekly_schedule_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "academic_time_slot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "academic_holiday" ADD CONSTRAINT "academic_holiday_calendarId_fkey" FOREIGN KEY ("calendarId") REFERENCES "semester_calendar"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subject_lecture_plan" ADD CONSTRAINT "subject_lecture_plan_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subject_lecture_plan" ADD CONSTRAINT "subject_lecture_plan_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "batch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subject_lecture_plan" ADD CONSTRAINT "subject_lecture_plan_divisionId_fkey" FOREIGN KEY ("divisionId") REFERENCES "division"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planned_lecture_session" ADD CONSTRAINT "planned_lecture_session_planId_fkey" FOREIGN KEY ("planId") REFERENCES "subject_lecture_plan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timetable_generation" ADD CONSTRAINT "timetable_generation_calendarId_fkey" FOREIGN KEY ("calendarId") REFERENCES "semester_calendar"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timetable_entry" ADD CONSTRAINT "timetable_entry_generationId_fkey" FOREIGN KEY ("generationId") REFERENCES "timetable_generation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timetable_entry" ADD CONSTRAINT "timetable_entry_plannedSessionId_fkey" FOREIGN KEY ("plannedSessionId") REFERENCES "planned_lecture_session"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timetable_entry" ADD CONSTRAINT "timetable_entry_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "academic_time_slot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timetable_entry" ADD CONSTRAINT "timetable_entry_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "academic_room"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lecture_session" ADD CONSTRAINT "lecture_session_plannedSessionId_fkey" FOREIGN KEY ("plannedSessionId") REFERENCES "planned_lecture_session"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lecture_session" ADD CONSTRAINT "lecture_session_planId_fkey" FOREIGN KEY ("planId") REFERENCES "subject_lecture_plan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lecture_session" ADD CONSTRAINT "lecture_session_calendarId_fkey" FOREIGN KEY ("calendarId") REFERENCES "semester_calendar"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lecture_session" ADD CONSTRAINT "lecture_session_generationId_fkey" FOREIGN KEY ("generationId") REFERENCES "timetable_generation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lecture_session" ADD CONSTRAINT "lecture_session_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lecture_session" ADD CONSTRAINT "lecture_session_divisionId_fkey" FOREIGN KEY ("divisionId") REFERENCES "division"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lecture_session" ADD CONSTRAINT "lecture_session_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "academic_time_slot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lecture_session" ADD CONSTRAINT "lecture_session_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "academic_room"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lecture_change" ADD CONSTRAINT "lecture_change_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "lecture_session"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "academic_alert_config" ADD CONSTRAINT "academic_alert_config_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "department"("id") ON DELETE CASCADE ON UPDATE CASCADE;
