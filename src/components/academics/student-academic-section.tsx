import { ShieldAlert } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { AppError } from "@/lib/errors/app-error";
import { getStudentAcademicRecord, listSubjects } from "@/modules/academics";
import { StudentAcademicView } from "./student-academic-view";

/** Loads one student's academic record through the service layer (which authorizes) and renders it. */
export async function StudentAcademicSection({ actor, studentId }: { actor: Parameters<typeof getStudentAcademicRecord>[0]; studentId: string }) {
  let loaded: { record: Awaited<ReturnType<typeof getStudentAcademicRecord>>; subjects: Awaited<ReturnType<typeof listSubjects>> };
  try {
    const record = await getStudentAcademicRecord(actor, studentId);
    const subjects = record.canManage ? await listSubjects(actor).catch(() => []) : [];
    loaded = { record, subjects };
  } catch (err) {
    if (err instanceof AppError && err.status === 403) {
      return <EmptyState icon={ShieldAlert} title="Academic records are not available to you" description="You can see this student's profile, but not their academic results." />;
    }
    throw err;
  }
  return <StudentAcademicView record={loaded.record} subjects={loaded.subjects} />;
}
