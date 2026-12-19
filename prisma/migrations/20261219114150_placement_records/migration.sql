-- CreateEnum
CREATE TYPE "PlacementStatus" AS ENUM ('OFFERED', 'ACCEPTED', 'JOINED', 'DECLINED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "PlacementVerificationStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED', 'CORRECTION_REQUESTED');

-- CreateEnum
CREATE TYPE "PlacementEventAction" AS ENUM ('CREATED', 'EDITED', 'VERIFIED', 'REJECTED', 'CORRECTION_REQUESTED', 'DOCUMENT_ADDED', 'DOCUMENT_REMOVED');

-- CreateTable
CREATE TABLE "placement_record" (
    "id" UUID NOT NULL,
    "studentId" TEXT NOT NULL,
    "companyName" TEXT NOT NULL,
    "companyKey" TEXT NOT NULL,
    "designation" TEXT NOT NULL,
    "designationKey" TEXT NOT NULL,
    "status" "PlacementStatus" NOT NULL,
    "offerYear" INTEGER NOT NULL,
    "joiningYear" INTEGER,
    "ctcLpa" DECIMAL(7,2),
    "verificationStatus" "PlacementVerificationStatus" NOT NULL DEFAULT 'PENDING',
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewRemarks" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "placement_record_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "placement_record_event" (
    "id" UUID NOT NULL,
    "placementId" UUID NOT NULL,
    "action" "PlacementEventAction" NOT NULL,
    "fromStatus" "PlacementVerificationStatus",
    "toStatus" "PlacementVerificationStatus",
    "remarks" TEXT,
    "changes" JSONB,
    "actorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "placement_record_event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "placement_document" (
    "id" UUID NOT NULL,
    "placementId" UUID NOT NULL,
    "studentId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removedAt" TIMESTAMP(3),
    "removedById" TEXT,

    CONSTRAINT "placement_document_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "placement_record_studentId_idx" ON "placement_record"("studentId");

-- CreateIndex
CREATE INDEX "placement_record_verificationStatus_idx" ON "placement_record"("verificationStatus");

-- CreateIndex
CREATE INDEX "placement_record_offerYear_idx" ON "placement_record"("offerYear");

-- CreateIndex
CREATE INDEX "placement_record_companyKey_idx" ON "placement_record"("companyKey");

-- CreateIndex
CREATE INDEX "placement_record_status_idx" ON "placement_record"("status");

-- CreateIndex
CREATE UNIQUE INDEX "placement_record_studentId_companyKey_designationKey_offerY_key" ON "placement_record"("studentId", "companyKey", "designationKey", "offerYear");

-- CreateIndex
CREATE INDEX "placement_record_event_placementId_createdAt_idx" ON "placement_record_event"("placementId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "placement_document_storageKey_key" ON "placement_document"("storageKey");

-- CreateIndex
CREATE INDEX "placement_document_placementId_idx" ON "placement_document"("placementId");

-- CreateIndex
CREATE INDEX "placement_document_studentId_idx" ON "placement_document"("studentId");

-- AddForeignKey
ALTER TABLE "placement_record" ADD CONSTRAINT "placement_record_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "student_profile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "placement_record_event" ADD CONSTRAINT "placement_record_event_placementId_fkey" FOREIGN KEY ("placementId") REFERENCES "placement_record"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "placement_document" ADD CONSTRAINT "placement_document_placementId_fkey" FOREIGN KEY ("placementId") REFERENCES "placement_record"("id") ON DELETE CASCADE ON UPDATE CASCADE;
