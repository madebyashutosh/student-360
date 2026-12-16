-- AlterTable
ALTER TABLE "timetable_generation" ADD COLUMN     "basedOnId" UUID,
ADD COLUMN     "sectionId" UUID;

-- CreateTable
CREATE TABLE "faculty_unavailability" (
    "id" UUID NOT NULL,
    "facultyId" TEXT NOT NULL,
    "departmentId" UUID,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "weekday" INTEGER,
    "startMinutes" INTEGER,
    "endMinutes" INTEGER,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "faculty_unavailability_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "faculty_unavailability_facultyId_startDate_endDate_idx" ON "faculty_unavailability"("facultyId", "startDate", "endDate");

-- CreateIndex
CREATE INDEX "faculty_unavailability_departmentId_idx" ON "faculty_unavailability"("departmentId");

-- CreateIndex
CREATE INDEX "timetable_generation_calendarId_sectionId_status_idx" ON "timetable_generation"("calendarId", "sectionId", "status");

-- CreateIndex
CREATE INDEX "timetable_generation_basedOnId_idx" ON "timetable_generation"("basedOnId");

-- AddForeignKey
ALTER TABLE "timetable_generation" ADD CONSTRAINT "timetable_generation_basedOnId_fkey" FOREIGN KEY ("basedOnId") REFERENCES "timetable_generation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
