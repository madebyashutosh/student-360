-- CreateTable
CREATE TABLE "section_calendar_assignment" (
    "id" UUID NOT NULL,
    "calendarId" UUID NOT NULL,
    "sectionId" UUID NOT NULL,
    "startDateOverride" DATE,
    "endDateOverride" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "section_calendar_assignment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "section_calendar_assignment_sectionId_idx" ON "section_calendar_assignment"("sectionId");

-- CreateIndex
CREATE UNIQUE INDEX "section_calendar_assignment_calendarId_sectionId_key" ON "section_calendar_assignment"("calendarId", "sectionId");

-- AddForeignKey
ALTER TABLE "section_calendar_assignment" ADD CONSTRAINT "section_calendar_assignment_calendarId_fkey" FOREIGN KEY ("calendarId") REFERENCES "semester_calendar"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "section_calendar_assignment" ADD CONSTRAINT "section_calendar_assignment_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "section"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
