import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { StudentAcademicSection } from "@/components/academics/student-academic-section";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { requireModulePage } from "@/modules/access";

export const metadata: Metadata = { title: "Student academics · Student 360" };

export default async function StudentAcademicPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireModulePage("academics", "VIEW");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  return (
    <>
      <PageHeader title="Student academic record" breadcrumbs={[{ label: "Academic Records", href: "/academics" }, { label: "Student" }]} actions={<HelpHint to="academicsStudentRecord" />} />
      <StudentAcademicSection actor={actor} studentId={id} />
    </>
  );
}
