-- CreateEnum
CREATE TYPE "CalendarStatus" AS ENUM ('DRAFT', 'ACTIVE', 'LOCKED');

-- CreateEnum
CREATE TYPE "WeeklyMode" AS ENUM ('INHERIT', 'CUSTOM');

-- CreateEnum
CREATE TYPE "CalendarImportStatus" AS ENUM ('PREVIEW', 'COMMITTED', 'DISCARDED');

-- AlterEnum
ALTER TYPE "HolidayKind" ADD VALUE 'SPECIAL_WORKING';

-- AlterTable
ALTER TABLE "academic_holiday" ADD COLUMN     "followsWeekday" INTEGER;

-- AlterTable
ALTER TABLE "section_calendar_assignment" ADD COLUMN     "weeklyMode" "WeeklyMode" NOT NULL DEFAULT 'INHERIT';

-- AlterTable
ALTER TABLE "semester_calendar" ADD COLUMN     "status" "CalendarStatus" NOT NULL DEFAULT 'ACTIVE';

-- CreateTable
CREATE TABLE "section_weekly_slot" (
    "id" UUID NOT NULL,
    "calendarId" UUID NOT NULL,
    "sectionId" UUID NOT NULL,
    "weekday" INTEGER NOT NULL,
    "slotId" UUID NOT NULL,
    "pattern" "SlotPattern" NOT NULL DEFAULT 'ANY',

    CONSTRAINT "section_weekly_slot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "calendar_import" (
    "id" UUID NOT NULL,
    "calendarId" UUID NOT NULL,
    "sectionId" UUID,
    "fileName" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "status" "CalendarImportStatus" NOT NULL DEFAULT 'PREVIEW',
    "parsed" JSONB NOT NULL,
    "issues" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT NOT NULL,
    "committedAt" TIMESTAMP(3),

    CONSTRAINT "calendar_import_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "section_weekly_slot_calendarId_sectionId_idx" ON "section_weekly_slot"("calendarId", "sectionId");

-- CreateIndex
CREATE INDEX "section_weekly_slot_slotId_idx" ON "section_weekly_slot"("slotId");

-- CreateIndex
CREATE UNIQUE INDEX "section_weekly_slot_calendarId_sectionId_weekday_slotId_key" ON "section_weekly_slot"("calendarId", "sectionId", "weekday", "slotId");

-- CreateIndex
CREATE INDEX "calendar_import_calendarId_status_idx" ON "calendar_import"("calendarId", "status");

-- AddForeignKey
ALTER TABLE "section_weekly_slot" ADD CONSTRAINT "section_weekly_slot_calendarId_fkey" FOREIGN KEY ("calendarId") REFERENCES "semester_calendar"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "section_weekly_slot" ADD CONSTRAINT "section_weekly_slot_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "section"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "section_weekly_slot" ADD CONSTRAINT "section_weekly_slot_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "academic_time_slot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendar_import" ADD CONSTRAINT "calendar_import_calendarId_fkey" FOREIGN KEY ("calendarId") REFERENCES "semester_calendar"("id") ON DELETE CASCADE ON UPDATE CASCADE;
