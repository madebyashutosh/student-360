-- CreateEnum
CREATE TYPE "AcademicStatus" AS ENUM ('ACTIVE', 'ON_LEAVE', 'GRADUATED', 'DISCONTINUED');

-- CreateEnum
CREATE TYPE "Gender" AS ENUM ('FEMALE', 'MALE', 'NON_BINARY', 'PREFER_NOT_TO_SAY');

-- CreateEnum
CREATE TYPE "ContactType" AS ENUM ('GUARDIAN', 'EMERGENCY');

-- AlterTable
ALTER TABLE "department" ADD COLUMN     "schoolId" UUID;

-- AlterTable
ALTER TABLE "user_profile" ADD COLUMN     "photoKey" TEXT;

-- CreateTable
CREATE TABLE "school" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "school_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_profile" (
    "userId" TEXT NOT NULL,
    "admissionNumber" TEXT NOT NULL,
    "admissionYear" INTEGER NOT NULL,
    "admissionDate" DATE,
    "dateOfBirth" DATE,
    "gender" "Gender",
    "personalEmail" TEXT,
    "batch" TEXT,
    "division" TEXT,
    "semester" INTEGER,
    "academicStatus" "AcademicStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "student_profile_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "guardian_contact" (
    "id" UUID NOT NULL,
    "studentUserId" TEXT NOT NULL,
    "contactType" "ContactType" NOT NULL,
    "name" TEXT NOT NULL,
    "relationship" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "guardian_contact_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "school_code_key" ON "school"("code");

-- CreateIndex
CREATE UNIQUE INDEX "student_profile_admissionNumber_key" ON "student_profile"("admissionNumber");

-- CreateIndex
CREATE INDEX "student_profile_academicStatus_idx" ON "student_profile"("academicStatus");

-- CreateIndex
CREATE INDEX "student_profile_admissionYear_idx" ON "student_profile"("admissionYear");

-- CreateIndex
CREATE INDEX "student_profile_batch_idx" ON "student_profile"("batch");

-- CreateIndex
CREATE INDEX "student_profile_division_idx" ON "student_profile"("division");

-- CreateIndex
CREATE INDEX "student_profile_semester_idx" ON "student_profile"("semester");

-- CreateIndex
CREATE UNIQUE INDEX "guardian_contact_studentUserId_contactType_key" ON "guardian_contact"("studentUserId", "contactType");

-- CreateIndex
CREATE INDEX "department_schoolId_idx" ON "department"("schoolId");

-- AddForeignKey
ALTER TABLE "student_profile" ADD CONSTRAINT "student_profile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guardian_contact" ADD CONSTRAINT "guardian_contact_studentUserId_fkey" FOREIGN KEY ("studentUserId") REFERENCES "student_profile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "department" ADD CONSTRAINT "department_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "school"("id") ON DELETE SET NULL ON UPDATE CASCADE;
