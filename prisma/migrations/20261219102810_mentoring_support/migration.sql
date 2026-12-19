-- CreateEnum
CREATE TYPE "MeetingType" AS ENUM ('IN_PERSON', 'ONLINE', 'PHONE', 'OTHER');

-- CreateEnum
CREATE TYPE "InterventionCategory" AS ENUM ('ACADEMIC', 'ATTENDANCE', 'PERSONAL', 'CAREER', 'WELFARE', 'OTHER');

-- CreateEnum
CREATE TYPE "InterventionPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- CreateEnum
CREATE TYPE "InterventionStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'FOLLOW_UP_REQUIRED', 'RESOLVED', 'CLOSED');

-- CreateEnum
CREATE TYPE "InterventionEventType" AS ENUM ('CREATED', 'STATUS_CHANGED', 'UPDATED');

-- CreateEnum
CREATE TYPE "FollowUpStatus" AS ENUM ('PENDING', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "MentoringEntityType" AS ENUM ('SESSION', 'INTERVENTION');

-- CreateTable
CREATE TABLE "mentor_assignment" (
    "id" UUID NOT NULL,
    "studentId" TEXT NOT NULL,
    "mentorId" TEXT NOT NULL,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "assignedById" TEXT NOT NULL,
    "reason" TEXT,
    "endedAt" TIMESTAMP(3),
    "endedById" TEXT,
    "endReason" TEXT,
    "activeStudentId" TEXT,

    CONSTRAINT "mentor_assignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mentoring_session" (
    "id" UUID NOT NULL,
    "studentId" TEXT NOT NULL,
    "mentorId" TEXT NOT NULL,
    "meetingDate" DATE NOT NULL,
    "meetingType" "MeetingType" NOT NULL,
    "summary" TEXT NOT NULL,
    "academicObservations" TEXT,
    "generalObservations" TEXT,
    "supportNeeds" TEXT,
    "nextSteps" TEXT,
    "confidentialNotes" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mentoring_session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "intervention" (
    "id" UUID NOT NULL,
    "studentId" TEXT NOT NULL,
    "category" "InterventionCategory" NOT NULL,
    "reason" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "actionPlan" TEXT,
    "responsibleId" TEXT NOT NULL,
    "priority" "InterventionPriority" NOT NULL DEFAULT 'MEDIUM',
    "status" "InterventionStatus" NOT NULL DEFAULT 'OPEN',
    "expectedFollowUpOn" DATE,
    "resolutionNotes" TEXT,
    "confidentialNotes" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "intervention_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "intervention_event" (
    "id" UUID NOT NULL,
    "interventionId" UUID NOT NULL,
    "type" "InterventionEventType" NOT NULL,
    "fromStatus" "InterventionStatus",
    "toStatus" "InterventionStatus",
    "note" TEXT,
    "actorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "intervention_event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "follow_up" (
    "id" UUID NOT NULL,
    "studentId" TEXT NOT NULL,
    "sessionId" UUID,
    "interventionId" UUID,
    "dueDate" DATE NOT NULL,
    "note" TEXT NOT NULL,
    "status" "FollowUpStatus" NOT NULL DEFAULT 'PENDING',
    "assignedToId" TEXT NOT NULL,
    "completedAt" TIMESTAMP(3),
    "completedById" TEXT,
    "completionNotes" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "follow_up_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mentoring_revision" (
    "id" UUID NOT NULL,
    "entityType" "MentoringEntityType" NOT NULL,
    "entityId" UUID NOT NULL,
    "studentId" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "changedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mentoring_revision_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "mentor_assignment_activeStudentId_key" ON "mentor_assignment"("activeStudentId");

-- CreateIndex
CREATE INDEX "mentor_assignment_studentId_assignedAt_idx" ON "mentor_assignment"("studentId", "assignedAt");

-- CreateIndex
CREATE INDEX "mentor_assignment_mentorId_endedAt_idx" ON "mentor_assignment"("mentorId", "endedAt");

-- CreateIndex
CREATE INDEX "mentoring_session_studentId_meetingDate_idx" ON "mentoring_session"("studentId", "meetingDate");

-- CreateIndex
CREATE INDEX "mentoring_session_mentorId_idx" ON "mentoring_session"("mentorId");

-- CreateIndex
CREATE INDEX "intervention_studentId_status_idx" ON "intervention"("studentId", "status");

-- CreateIndex
CREATE INDEX "intervention_status_priority_idx" ON "intervention"("status", "priority");

-- CreateIndex
CREATE INDEX "intervention_responsibleId_idx" ON "intervention"("responsibleId");

-- CreateIndex
CREATE INDEX "intervention_createdById_idx" ON "intervention"("createdById");

-- CreateIndex
CREATE INDEX "intervention_event_interventionId_createdAt_idx" ON "intervention_event"("interventionId", "createdAt");

-- CreateIndex
CREATE INDEX "follow_up_studentId_status_idx" ON "follow_up"("studentId", "status");

-- CreateIndex
CREATE INDEX "follow_up_status_dueDate_idx" ON "follow_up"("status", "dueDate");

-- CreateIndex
CREATE INDEX "follow_up_assignedToId_status_idx" ON "follow_up"("assignedToId", "status");

-- CreateIndex
CREATE INDEX "follow_up_sessionId_idx" ON "follow_up"("sessionId");

-- CreateIndex
CREATE INDEX "follow_up_interventionId_idx" ON "follow_up"("interventionId");

-- CreateIndex
CREATE INDEX "mentoring_revision_entityType_entityId_createdAt_idx" ON "mentoring_revision"("entityType", "entityId", "createdAt");

-- CreateIndex
CREATE INDEX "mentoring_revision_studentId_idx" ON "mentoring_revision"("studentId");

-- AddForeignKey
ALTER TABLE "mentor_assignment" ADD CONSTRAINT "mentor_assignment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "student_profile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mentoring_session" ADD CONSTRAINT "mentoring_session_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "student_profile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "intervention" ADD CONSTRAINT "intervention_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "student_profile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "intervention_event" ADD CONSTRAINT "intervention_event_interventionId_fkey" FOREIGN KEY ("interventionId") REFERENCES "intervention"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "follow_up" ADD CONSTRAINT "follow_up_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "student_profile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "follow_up" ADD CONSTRAINT "follow_up_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "mentoring_session"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "follow_up" ADD CONSTRAINT "follow_up_interventionId_fkey" FOREIGN KEY ("interventionId") REFERENCES "intervention"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mentoring_revision" ADD CONSTRAINT "mentoring_revision_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "student_profile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;
