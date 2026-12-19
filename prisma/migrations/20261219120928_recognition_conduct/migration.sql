-- CreateEnum
CREATE TYPE "ConductCaseStatus" AS ENUM ('REPORTED', 'UNDER_REVIEW', 'AWAITING_RESPONSE', 'RESPONSE_RECEIVED', 'DECISION_PENDING', 'CONFIRMED', 'NOT_SUBSTANTIATED', 'INCONCLUSIVE', 'CLOSED');

-- CreateEnum
CREATE TYPE "ConductFinding" AS ENUM ('CONFIRMED', 'NOT_SUBSTANTIATED', 'INCONCLUSIVE');

-- CreateEnum
CREATE TYPE "ConductActionKind" AS ENUM ('FORMAL_WARNING', 'OTHER_DISCIPLINARY_ACTION');

-- CreateEnum
CREATE TYPE "ConductNoteKind" AS ENUM ('REVIEW', 'RESPONSE');

-- CreateEnum
CREATE TYPE "ConductRequestStatus" AS ENUM ('OPEN', 'RESPONDED', 'CLOSED');

-- CreateEnum
CREATE TYPE "ConductDocumentKind" AS ENUM ('EVIDENCE', 'RESPONSE_ATTACHMENT', 'DECISION_DOCUMENT');

-- CreateEnum
CREATE TYPE "ConductEventAction" AS ENUM ('REPORTED', 'EDITED', 'REVIEWER_ASSIGNED', 'REVIEW_STARTED', 'NOTE_ADDED', 'RESPONSE_REQUESTED', 'RESPONSE_SUBMITTED', 'MARKED_READY', 'DECISION_RECORDED', 'ACTION_RECORDED', 'DECISION_COMMUNICATED', 'CLOSED', 'DOCUMENT_ADDED', 'DOCUMENT_REMOVED');

-- CreateEnum
CREATE TYPE "RecognitionStatus" AS ENUM ('ACTIVE', 'WITHDRAWN');

-- CreateTable
CREATE TABLE "conduct_category" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "conduct_category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conduct_case" (
    "id" UUID NOT NULL,
    "caseNumber" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "categoryId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "incidentDate" DATE NOT NULL,
    "reportedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reportedById" TEXT NOT NULL,
    "departmentId" UUID,
    "status" "ConductCaseStatus" NOT NULL DEFAULT 'REPORTED',
    "reviewerId" TEXT,
    "reviewerAssignedAt" TIMESTAMP(3),
    "reviewerAssignedById" TEXT,
    "closedAt" TIMESTAMP(3),
    "closedById" TEXT,
    "closeRemarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "conduct_case_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conduct_response_request" (
    "id" UUID NOT NULL,
    "caseId" UUID NOT NULL,
    "requestedById" TEXT NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deadline" DATE,
    "sharedSummary" TEXT NOT NULL,
    "status" "ConductRequestStatus" NOT NULL DEFAULT 'OPEN',
    "closedAt" TIMESTAMP(3),

    CONSTRAINT "conduct_response_request_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conduct_student_response" (
    "id" UUID NOT NULL,
    "caseId" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "studentId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "isLate" BOOLEAN NOT NULL DEFAULT false,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "conduct_student_response_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conduct_note" (
    "id" UUID NOT NULL,
    "caseId" UUID NOT NULL,
    "kind" "ConductNoteKind" NOT NULL,
    "body" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "conduct_note_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conduct_decision" (
    "id" UUID NOT NULL,
    "caseId" UUID NOT NULL,
    "finding" "ConductFinding" NOT NULL,
    "rationale" TEXT NOT NULL,
    "revisionReason" TEXT,
    "decidedById" TEXT NOT NULL,
    "decidedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "communicatedAt" TIMESTAMP(3),
    "communicatedById" TEXT,
    "communicationText" TEXT,

    CONSTRAINT "conduct_decision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conduct_action" (
    "id" UUID NOT NULL,
    "caseId" UUID NOT NULL,
    "decisionId" UUID NOT NULL,
    "kind" "ConductActionKind" NOT NULL,
    "description" TEXT NOT NULL,
    "effectiveDate" DATE,
    "recordedById" TEXT NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "conduct_action_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conduct_document" (
    "id" UUID NOT NULL,
    "caseId" UUID NOT NULL,
    "kind" "ConductDocumentKind" NOT NULL,
    "responseId" UUID,
    "studentId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sharedWithStudent" BOOLEAN NOT NULL DEFAULT false,
    "removedAt" TIMESTAMP(3),
    "removedById" TEXT,

    CONSTRAINT "conduct_document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conduct_event" (
    "id" UUID NOT NULL,
    "caseId" UUID NOT NULL,
    "action" "ConductEventAction" NOT NULL,
    "fromStatus" "ConductCaseStatus",
    "toStatus" "ConductCaseStatus",
    "details" JSONB,
    "actorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "conduct_event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recognition_category" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "recognition_category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recognition_badge" (
    "id" UUID NOT NULL,
    "categoryId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "recognition_badge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_recognition" (
    "id" UUID NOT NULL,
    "studentId" TEXT NOT NULL,
    "categoryId" UUID NOT NULL,
    "badgeId" UUID,
    "title" TEXT NOT NULL,
    "remarks" TEXT,
    "recognitionDate" DATE NOT NULL,
    "issuingDepartmentId" UUID,
    "issuingAuthority" TEXT,
    "status" "RecognitionStatus" NOT NULL DEFAULT 'ACTIVE',
    "withdrawnAt" TIMESTAMP(3),
    "withdrawnById" TEXT,
    "withdrawnReason" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "student_recognition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recognition_document" (
    "id" UUID NOT NULL,
    "recognitionId" UUID NOT NULL,
    "studentId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removedAt" TIMESTAMP(3),
    "removedById" TEXT,

    CONSTRAINT "recognition_document_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "conduct_category_code_key" ON "conduct_category"("code");

-- CreateIndex
CREATE UNIQUE INDEX "conduct_category_name_key" ON "conduct_category"("name");

-- CreateIndex
CREATE UNIQUE INDEX "conduct_case_caseNumber_key" ON "conduct_case"("caseNumber");

-- CreateIndex
CREATE INDEX "conduct_case_studentId_idx" ON "conduct_case"("studentId");

-- CreateIndex
CREATE INDEX "conduct_case_categoryId_idx" ON "conduct_case"("categoryId");

-- CreateIndex
CREATE INDEX "conduct_case_status_idx" ON "conduct_case"("status");

-- CreateIndex
CREATE INDEX "conduct_case_departmentId_idx" ON "conduct_case"("departmentId");

-- CreateIndex
CREATE INDEX "conduct_case_incidentDate_idx" ON "conduct_case"("incidentDate");

-- CreateIndex
CREATE INDEX "conduct_case_reportedAt_idx" ON "conduct_case"("reportedAt");

-- CreateIndex
CREATE INDEX "conduct_case_reportedById_idx" ON "conduct_case"("reportedById");

-- CreateIndex
CREATE INDEX "conduct_case_reviewerId_idx" ON "conduct_case"("reviewerId");

-- CreateIndex
CREATE INDEX "conduct_response_request_caseId_requestedAt_idx" ON "conduct_response_request"("caseId", "requestedAt");

-- CreateIndex
CREATE UNIQUE INDEX "conduct_student_response_requestId_key" ON "conduct_student_response"("requestId");

-- CreateIndex
CREATE INDEX "conduct_student_response_caseId_idx" ON "conduct_student_response"("caseId");

-- CreateIndex
CREATE INDEX "conduct_note_caseId_createdAt_idx" ON "conduct_note"("caseId", "createdAt");

-- CreateIndex
CREATE INDEX "conduct_decision_caseId_decidedAt_idx" ON "conduct_decision"("caseId", "decidedAt");

-- CreateIndex
CREATE INDEX "conduct_action_caseId_idx" ON "conduct_action"("caseId");

-- CreateIndex
CREATE UNIQUE INDEX "conduct_document_storageKey_key" ON "conduct_document"("storageKey");

-- CreateIndex
CREATE INDEX "conduct_document_caseId_idx" ON "conduct_document"("caseId");

-- CreateIndex
CREATE INDEX "conduct_document_studentId_idx" ON "conduct_document"("studentId");

-- CreateIndex
CREATE INDEX "conduct_event_caseId_createdAt_idx" ON "conduct_event"("caseId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "recognition_category_code_key" ON "recognition_category"("code");

-- CreateIndex
CREATE UNIQUE INDEX "recognition_category_name_key" ON "recognition_category"("name");

-- CreateIndex
CREATE UNIQUE INDEX "recognition_badge_categoryId_name_key" ON "recognition_badge"("categoryId", "name");

-- CreateIndex
CREATE INDEX "student_recognition_studentId_idx" ON "student_recognition"("studentId");

-- CreateIndex
CREATE INDEX "student_recognition_categoryId_idx" ON "student_recognition"("categoryId");

-- CreateIndex
CREATE INDEX "student_recognition_badgeId_idx" ON "student_recognition"("badgeId");

-- CreateIndex
CREATE INDEX "student_recognition_recognitionDate_idx" ON "student_recognition"("recognitionDate");

-- CreateIndex
CREATE INDEX "student_recognition_status_idx" ON "student_recognition"("status");

-- CreateIndex
CREATE INDEX "student_recognition_issuingDepartmentId_idx" ON "student_recognition"("issuingDepartmentId");

-- CreateIndex
CREATE UNIQUE INDEX "recognition_document_storageKey_key" ON "recognition_document"("storageKey");

-- CreateIndex
CREATE INDEX "recognition_document_recognitionId_idx" ON "recognition_document"("recognitionId");

-- CreateIndex
CREATE INDEX "recognition_document_studentId_idx" ON "recognition_document"("studentId");

-- AddForeignKey
ALTER TABLE "conduct_case" ADD CONSTRAINT "conduct_case_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "student_profile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conduct_case" ADD CONSTRAINT "conduct_case_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "conduct_category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conduct_case" ADD CONSTRAINT "conduct_case_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conduct_response_request" ADD CONSTRAINT "conduct_response_request_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "conduct_case"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conduct_student_response" ADD CONSTRAINT "conduct_student_response_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "conduct_case"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conduct_student_response" ADD CONSTRAINT "conduct_student_response_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "conduct_response_request"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conduct_note" ADD CONSTRAINT "conduct_note_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "conduct_case"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conduct_decision" ADD CONSTRAINT "conduct_decision_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "conduct_case"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conduct_action" ADD CONSTRAINT "conduct_action_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "conduct_case"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conduct_action" ADD CONSTRAINT "conduct_action_decisionId_fkey" FOREIGN KEY ("decisionId") REFERENCES "conduct_decision"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conduct_document" ADD CONSTRAINT "conduct_document_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "conduct_case"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conduct_event" ADD CONSTRAINT "conduct_event_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "conduct_case"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recognition_badge" ADD CONSTRAINT "recognition_badge_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "recognition_category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_recognition" ADD CONSTRAINT "student_recognition_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "student_profile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_recognition" ADD CONSTRAINT "student_recognition_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "recognition_category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_recognition" ADD CONSTRAINT "student_recognition_badgeId_fkey" FOREIGN KEY ("badgeId") REFERENCES "recognition_badge"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_recognition" ADD CONSTRAINT "student_recognition_issuingDepartmentId_fkey" FOREIGN KEY ("issuingDepartmentId") REFERENCES "department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recognition_document" ADD CONSTRAINT "recognition_document_recognitionId_fkey" FOREIGN KEY ("recognitionId") REFERENCES "student_recognition"("id") ON DELETE CASCADE ON UPDATE CASCADE;
