-- CreateEnum
CREATE TYPE "CgpaAttemptPolicy" AS ENUM ('LATEST', 'BEST');

-- CreateEnum
CREATE TYPE "ResultPublication" AS ENUM ('DRAFT', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "ResultOutcome" AS ENUM ('PASS', 'FAIL');

-- CreateEnum
CREATE TYPE "MarksImportStatus" AS ENUM ('STAGED', 'IMPORTED');

-- CreateTable
CREATE TABLE "grading_scheme" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "maxGradePoint" DECIMAL(4,2) NOT NULL,
    "cgpaAttemptPolicy" "CgpaAttemptPolicy" NOT NULL DEFAULT 'LATEST',
    "cgpaIncludesFailed" BOOLEAN NOT NULL DEFAULT false,
    "goodStandingMinCgpa" DECIMAL(4,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,
    "updatedById" TEXT,

    CONSTRAINT "grading_scheme_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grade_band" (
    "id" UUID NOT NULL,
    "schemeId" UUID NOT NULL,
    "grade" TEXT NOT NULL,
    "minPercent" DECIMAL(5,2) NOT NULL,
    "gradePoints" DECIMAL(4,2) NOT NULL,
    "isPass" BOOLEAN NOT NULL,

    CONSTRAINT "grade_band_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subject" (
    "id" UUID NOT NULL,
    "departmentId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "credits" DECIMAL(4,1) NOT NULL,
    "semester" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,
    "updatedById" TEXT,

    CONSTRAINT "subject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subject_allocation" (
    "id" UUID NOT NULL,
    "studentId" TEXT NOT NULL,
    "subjectId" UUID NOT NULL,
    "semester" INTEGER NOT NULL,
    "academicYear" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT,

    CONSTRAINT "subject_allocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_academic_mapping" (
    "id" UUID NOT NULL,
    "studentId" TEXT NOT NULL,
    "departmentId" UUID,
    "batch" TEXT,
    "division" TEXT,
    "semester" INTEGER,
    "effectiveFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "effectiveTo" TIMESTAMP(3),

    CONSTRAINT "student_academic_mapping_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "examination" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "academicYear" TEXT NOT NULL,
    "semester" INTEGER NOT NULL,
    "departmentId" UUID NOT NULL,
    "batch" TEXT NOT NULL,
    "gradingSchemeId" UUID NOT NULL,
    "defaultMaxMarks" DECIMAL(7,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT,

    CONSTRAINT "examination_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subject_result" (
    "id" UUID NOT NULL,
    "studentId" TEXT NOT NULL,
    "subjectId" UUID NOT NULL,
    "examinationId" UUID NOT NULL,
    "attemptNumber" INTEGER NOT NULL,
    "marksObtained" DECIMAL(7,2) NOT NULL,
    "maxMarks" DECIMAL(7,2) NOT NULL,
    "grade" TEXT NOT NULL,
    "gradePoints" DECIMAL(4,2) NOT NULL,
    "outcome" "ResultOutcome" NOT NULL,
    "publication" "ResultPublication" NOT NULL DEFAULT 'DRAFT',
    "importId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,
    "publishedAt" TIMESTAMP(3),
    "publishedById" TEXT,

    CONSTRAINT "subject_result_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "marks_import" (
    "id" UUID NOT NULL,
    "examinationId" UUID NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileHash" TEXT NOT NULL,
    "headers" JSONB NOT NULL,
    "rows" JSONB NOT NULL,
    "rowCount" INTEGER NOT NULL,
    "status" "MarksImportStatus" NOT NULL DEFAULT 'STAGED',
    "mapping" JSONB,
    "summary" JSONB,
    "importedCount" INTEGER NOT NULL DEFAULT 0,
    "uploadedById" TEXT NOT NULL,
    "uploadedBy" TEXT NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "importedAt" TIMESTAMP(3),

    CONSTRAINT "marks_import_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "grading_scheme_code_key" ON "grading_scheme"("code");

-- CreateIndex
CREATE UNIQUE INDEX "grade_band_schemeId_grade_key" ON "grade_band"("schemeId", "grade");

-- CreateIndex
CREATE UNIQUE INDEX "grade_band_schemeId_minPercent_key" ON "grade_band"("schemeId", "minPercent");

-- CreateIndex
CREATE INDEX "subject_departmentId_semester_idx" ON "subject"("departmentId", "semester");

-- CreateIndex
CREATE UNIQUE INDEX "subject_departmentId_code_key" ON "subject"("departmentId", "code");

-- CreateIndex
CREATE INDEX "subject_allocation_studentId_semester_idx" ON "subject_allocation"("studentId", "semester");

-- CreateIndex
CREATE INDEX "subject_allocation_subjectId_idx" ON "subject_allocation"("subjectId");

-- CreateIndex
CREATE UNIQUE INDEX "subject_allocation_studentId_subjectId_semester_key" ON "subject_allocation"("studentId", "subjectId", "semester");

-- CreateIndex
CREATE INDEX "student_academic_mapping_studentId_effectiveFrom_idx" ON "student_academic_mapping"("studentId", "effectiveFrom");

-- CreateIndex
CREATE INDEX "examination_departmentId_batch_semester_idx" ON "examination"("departmentId", "batch", "semester");

-- CreateIndex
CREATE UNIQUE INDEX "examination_departmentId_batch_semester_academicYear_name_key" ON "examination"("departmentId", "batch", "semester", "academicYear", "name");

-- CreateIndex
CREATE INDEX "subject_result_examinationId_publication_idx" ON "subject_result"("examinationId", "publication");

-- CreateIndex
CREATE INDEX "subject_result_studentId_publication_idx" ON "subject_result"("studentId", "publication");

-- CreateIndex
CREATE INDEX "subject_result_subjectId_idx" ON "subject_result"("subjectId");

-- CreateIndex
CREATE INDEX "subject_result_importId_idx" ON "subject_result"("importId");

-- CreateIndex
CREATE UNIQUE INDEX "subject_result_studentId_subjectId_examinationId_key" ON "subject_result"("studentId", "subjectId", "examinationId");

-- CreateIndex
CREATE UNIQUE INDEX "subject_result_studentId_subjectId_attemptNumber_key" ON "subject_result"("studentId", "subjectId", "attemptNumber");

-- CreateIndex
CREATE INDEX "marks_import_examinationId_uploadedAt_idx" ON "marks_import"("examinationId", "uploadedAt");

-- CreateIndex
CREATE INDEX "marks_import_examinationId_fileHash_idx" ON "marks_import"("examinationId", "fileHash");

-- AddForeignKey
ALTER TABLE "grade_band" ADD CONSTRAINT "grade_band_schemeId_fkey" FOREIGN KEY ("schemeId") REFERENCES "grading_scheme"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subject" ADD CONSTRAINT "subject_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subject_allocation" ADD CONSTRAINT "subject_allocation_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "student_profile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subject_allocation" ADD CONSTRAINT "subject_allocation_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_academic_mapping" ADD CONSTRAINT "student_academic_mapping_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "student_profile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_academic_mapping" ADD CONSTRAINT "student_academic_mapping_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination" ADD CONSTRAINT "examination_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination" ADD CONSTRAINT "examination_gradingSchemeId_fkey" FOREIGN KEY ("gradingSchemeId") REFERENCES "grading_scheme"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subject_result" ADD CONSTRAINT "subject_result_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "student_profile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subject_result" ADD CONSTRAINT "subject_result_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subject_result" ADD CONSTRAINT "subject_result_examinationId_fkey" FOREIGN KEY ("examinationId") REFERENCES "examination"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subject_result" ADD CONSTRAINT "subject_result_importId_fkey" FOREIGN KEY ("importId") REFERENCES "marks_import"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marks_import" ADD CONSTRAINT "marks_import_examinationId_fkey" FOREIGN KEY ("examinationId") REFERENCES "examination"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
