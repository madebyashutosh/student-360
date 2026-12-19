import type { Metadata } from "next";
import { ReportIncidentForm } from "@/components/conduct/report-form";
import { Panel } from "@/components/conduct/conduct-ui";
import { PageHeader } from "@/components/shared/page-header";
import { getConductOptions } from "@/modules/conduct";
import { requireReportPage } from "../guards";

export const metadata: Metadata = { title: "Report incident · Student 360" };

export default async function ReportIncidentPage() {
  const { actor } = await requireReportPage();
  const options = await getConductOptions(actor);
  return (
    <>
      <PageHeader
        title="Report an incident"
        description="File a confidential incident report for review."
        breadcrumbs={[{ label: "Conduct Records", href: "/conduct/cases" }, { label: "Report incident" }]}
      />
      <Panel title="Incident report">
        <div className="p-4"><ReportIncidentForm categories={options.categories} /></div>
      </Panel>
    </>
  );
}
