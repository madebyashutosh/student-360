import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { StudentDirectory } from "@/components/students/student-directory";
import { requireModulePage } from "@/modules/access";

export const metadata: Metadata = { title: "Students · Student 360" };

export default async function StudentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await requireModulePage("students", "VIEW");
  // A student has no directory to browse; send them to their own record.
  if (actor.roles.every((r) => r === "STUDENT")) redirect(`/students/${actor.userId}`);
  return (
    <>
      <PageHeader
        title="Students"
        description="Find students and manage admission and academic details."
        breadcrumbs={[{ label: "Students" }]}
        actions={<HelpHint to="students" />}
      />
      <StudentDirectory actor={actor} searchParams={await searchParams} />
    </>
  );
}
