-- CreateEnum
CREATE TYPE "EventCategory" AS ENUM ('HACKATHON', 'TECHNICAL_COMPETITION', 'CULTURAL', 'SPORTS', 'WORKSHOP_SEMINAR', 'INSTITUTIONAL', 'CLUB', 'OTHER');

-- CreateEnum
CREATE TYPE "EventParticipationMode" AS ENUM ('INDIVIDUAL', 'TEAM', 'INDIVIDUAL_OR_TEAM');

-- CreateEnum
CREATE TYPE "ParticipationRole" AS ENUM ('INDIVIDUAL', 'TEAM_MEMBER', 'VOLUNTEER', 'ORGANIZER', 'REPRESENTATIVE');

-- CreateEnum
CREATE TYPE "AchievementCategory" AS ENUM ('ACADEMIC', 'HACKATHON', 'TECHNICAL', 'SPORTS', 'CULTURAL', 'LEADERSHIP', 'INSTITUTIONAL_AWARD', 'CONTRIBUTION', 'CERTIFICATION', 'OTHER');

-- CreateEnum
CREATE TYPE "AchievementLevel" AS ENUM ('INSTITUTIONAL', 'INTER_COLLEGE', 'STATE', 'NATIONAL', 'INTERNATIONAL');

-- CreateEnum
CREATE TYPE "AchievementSource" AS ENUM ('STUDENT', 'STAFF');

-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('PENDING_VERIFICATION', 'UNDER_REVIEW', 'CORRECTION_REQUESTED', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "VerificationAction" AS ENUM ('SUBMITTED', 'CREATED_BY_STAFF', 'EDITED', 'RESUBMITTED', 'REOPENED', 'REVIEW_STARTED', 'APPROVED', 'REJECTED', 'CORRECTION_REQUESTED');

-- CreateEnum
CREATE TYPE "EventDocumentKind" AS ENUM ('CERTIFICATE', 'PARTICIPATION_CERTIFICATE', 'AWARD_DOCUMENT', 'PHOTO', 'OTHER');

-- CreateTable
CREATE TABLE "event" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "category" "EventCategory" NOT NULL,
    "description" TEXT,
    "organizer" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "venue" TEXT,
    "participationMode" "EventParticipationMode" NOT NULL DEFAULT 'INDIVIDUAL_OR_TEAM',
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_participation" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "studentId" TEXT NOT NULL,
    "role" "ParticipationRole" NOT NULL,
    "participationDate" DATE NOT NULL,
    "teamName" TEXT,
    "teamMembers" TEXT[],
    "result" TEXT,
    "position" TEXT,
    "verificationStatus" "VerificationStatus" NOT NULL DEFAULT 'APPROVED',
    "verifiedById" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "event_participation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "achievement" (
    "id" UUID NOT NULL,
    "studentId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" "AchievementCategory" NOT NULL,
    "description" TEXT,
    "eventId" UUID,
    "eventName" TEXT,
    "organizer" TEXT,
    "achievementDate" DATE NOT NULL,
    "level" "AchievementLevel" NOT NULL,
    "position" TEXT,
    "awardDetails" TEXT,
    "isTeam" BOOLEAN NOT NULL DEFAULT false,
    "teamMembers" TEXT[],
    "links" TEXT[],
    "source" "AchievementSource" NOT NULL,
    "status" "VerificationStatus" NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewRemarks" TEXT,

    CONSTRAINT "achievement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "achievement_revision" (
    "id" UUID NOT NULL,
    "achievementId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "changedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "achievement_revision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "achievement_verification_event" (
    "id" UUID NOT NULL,
    "achievementId" UUID NOT NULL,
    "action" "VerificationAction" NOT NULL,
    "fromStatus" "VerificationStatus",
    "toStatus" "VerificationStatus" NOT NULL,
    "remarks" TEXT,
    "actorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "achievement_verification_event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_document" (
    "id" UUID NOT NULL,
    "kind" "EventDocumentKind" NOT NULL,
    "eventId" UUID,
    "participationId" UUID,
    "achievementId" UUID,
    "studentId" TEXT,
    "fileName" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removedAt" TIMESTAMP(3),
    "removedById" TEXT,

    CONSTRAINT "event_document_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "event_startDate_idx" ON "event"("startDate");

-- CreateIndex
CREATE INDEX "event_category_startDate_idx" ON "event"("category", "startDate");

-- CreateIndex
CREATE INDEX "event_participation_studentId_participationDate_idx" ON "event_participation"("studentId", "participationDate");

-- CreateIndex
CREATE INDEX "event_participation_verificationStatus_idx" ON "event_participation"("verificationStatus");

-- CreateIndex
CREATE UNIQUE INDEX "event_participation_eventId_studentId_key" ON "event_participation"("eventId", "studentId");

-- CreateIndex
CREATE INDEX "achievement_studentId_status_idx" ON "achievement"("studentId", "status");

-- CreateIndex
CREATE INDEX "achievement_status_createdAt_idx" ON "achievement"("status", "createdAt");

-- CreateIndex
CREATE INDEX "achievement_achievementDate_idx" ON "achievement"("achievementDate");

-- CreateIndex
CREATE INDEX "achievement_category_idx" ON "achievement"("category");

-- CreateIndex
CREATE INDEX "achievement_eventId_idx" ON "achievement"("eventId");

-- CreateIndex
CREATE INDEX "achievement_revision_achievementId_createdAt_idx" ON "achievement_revision"("achievementId", "createdAt");

-- CreateIndex
CREATE INDEX "achievement_verification_event_achievementId_createdAt_idx" ON "achievement_verification_event"("achievementId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "event_document_storageKey_key" ON "event_document"("storageKey");

-- CreateIndex
CREATE INDEX "event_document_eventId_idx" ON "event_document"("eventId");

-- CreateIndex
CREATE INDEX "event_document_participationId_idx" ON "event_document"("participationId");

-- CreateIndex
CREATE INDEX "event_document_achievementId_idx" ON "event_document"("achievementId");

-- CreateIndex
CREATE INDEX "event_document_studentId_idx" ON "event_document"("studentId");

-- AddForeignKey
ALTER TABLE "event_participation" ADD CONSTRAINT "event_participation_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_participation" ADD CONSTRAINT "event_participation_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "student_profile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "achievement" ADD CONSTRAINT "achievement_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "student_profile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "achievement" ADD CONSTRAINT "achievement_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "event"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "achievement_revision" ADD CONSTRAINT "achievement_revision_achievementId_fkey" FOREIGN KEY ("achievementId") REFERENCES "achievement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "achievement_verification_event" ADD CONSTRAINT "achievement_verification_event_achievementId_fkey" FOREIGN KEY ("achievementId") REFERENCES "achievement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_document" ADD CONSTRAINT "event_document_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_document" ADD CONSTRAINT "event_document_participationId_fkey" FOREIGN KEY ("participationId") REFERENCES "event_participation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_document" ADD CONSTRAINT "event_document_achievementId_fkey" FOREIGN KEY ("achievementId") REFERENCES "achievement"("id") ON DELETE CASCADE ON UPDATE CASCADE;
