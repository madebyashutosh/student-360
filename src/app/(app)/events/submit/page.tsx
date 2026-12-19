import type { Metadata } from "next";
import { SubmitAchievementForm } from "@/components/events/achievement-form";
import { Panel } from "@/components/events/events-ui";
import { PageHeader } from "@/components/shared/page-header";
import { requireStudentPage } from "../guards";

export const metadata: Metadata = { title: "Submit achievement · Student 360" };

export default async function SubmitAchievementPage() {
  await requireStudentPage();
  return (
    <>
      <PageHeader
        title="Submit an achievement"
        description="Add the details and your certificate or supporting evidence. Staff will verify it before it appears on your profile."
        breadcrumbs={[{ label: "Events & Achievements", href: "/events/my-achievements" }, { label: "Submit Achievement" }]}
      />
      <Panel title="Achievement details">
        <div className="p-4"><SubmitAchievementForm /></div>
      </Panel>
    </>
  );
}
