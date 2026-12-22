"use client";

import { useState } from "react";
import { AllocationPanel, EditResultDialog, SemesterCards } from "@/components/academics/student-academic-view";
import type { ResultView, StudentAcademicRecord, SubjectView } from "@/modules/academics/shared";

/** Unpublished results with their edit dialog. Rendered only for staff who may manage marks. */
export function DraftResults({ blocks }: { blocks: StudentAcademicRecord["drafts"] }) {
  const [editing, setEditing] = useState<ResultView | null>(null);
  return (
    <>
      <SemesterCards blocks={blocks} onEdit={setEditing} draft />
      <EditResultDialog result={editing} onClose={() => setEditing(null)} />
    </>
  );
}

export function SubjectAllocation({ record, subjects }: { record: StudentAcademicRecord; subjects: SubjectView[] }) {
  return <AllocationPanel record={record} subjects={subjects} />;
}
