import type { Metadata } from "next";
import { Panel } from "@/components/placements/placements-ui";
import { NewPlacementForm } from "@/components/placements/placement-form";
import { PageHeader } from "@/components/shared/page-header";
import { requireRecordPage } from "../guards";

export const metadata: Metadata = { title: "Add placement · Student 360" };

export default async function NewPlacementPage() {
  await requireRecordPage();
  return (
    <>
      <PageHeader
        title="Add placement record"
        description="Record a placement outcome for an existing student. This is an institutional record, not a job application."
        breadcrumbs={[{ label: "Placement Records", href: "/placements" }, { label: "Placed students", href: "/placements/records" }, { label: "Add placement" }]}
      />
      <Panel title="Placement details">
        <div className="p-4"><NewPlacementForm /></div>
      </Panel>
    </>
  );
}
