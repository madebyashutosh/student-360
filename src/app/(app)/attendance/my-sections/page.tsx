import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MySectionsList } from "@/components/attendance/teacher/my-sections-list";
import { PageHeader } from "@/components/shared/page-header";
import { requireModulePage } from "@/modules/access";
import { getMySections, isTeacherOnly } from "@/modules/attendance";

export const metadata: Metadata = { title: "My sections · Student 360" };

export default async function MySectionsPage() {
  const actor = await requireModulePage("attendance", "CREATE");
  if (!isTeacherOnly(actor)) redirect("/attendance");
  return (
    <>
      <PageHeader title="My sections" description="The subjects and sections assigned to you. Open one to see its attendance history." breadcrumbs={[{ label: "Attendance", href: "/attendance" }, { label: "My sections" }]} />
      <MySectionsList sections={await getMySections(actor)} />
    </>
  );
}
