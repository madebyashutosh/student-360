import type { Metadata } from "next";
import { NewRecognitionForm } from "@/components/recognition/recognition-form";
import { Panel } from "@/components/recognition/recognition-ui";
import { PageHeader } from "@/components/shared/page-header";
import { getRecognitionOptions, listCategories } from "@/modules/recognition";
import { requireRecordPage } from "../guards";

export const metadata: Metadata = { title: "Add recognition · Student 360" };

export default async function NewRecognitionPage() {
  const { actor } = await requireRecordPage();
  const [catalog, options] = await Promise.all([listCategories(actor), getRecognitionOptions(actor)]);
  return (
    <>
      <PageHeader
        title="Add recognition"
        description="Recognize an existing student's achievement or contribution. It appears on their profile."
        breadcrumbs={[{ label: "Recognition", href: "/recognition" }, { label: "Directory", href: "/recognition/records" }, { label: "Add recognition" }]}
      />
      <Panel title="Recognition details">
        <div className="p-4"><NewRecognitionForm catalog={catalog} departments={options.departments} /></div>
      </Panel>
    </>
  );
}
