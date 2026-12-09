import type { Metadata } from "next";
import { ShieldAlert } from "lucide-react";
import { MarksUploadWizard } from "@/components/academics/marks-upload-wizard";
import { EmptyState } from "@/components/shared/empty-state";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { AppError } from "@/lib/errors/app-error";
import { requireModulePage } from "@/modules/access";
import { listExaminations, listMarksImports } from "@/modules/academics";

export const metadata: Metadata = { title: "Marks upload · Student 360" };

export default async function MarksUploadPage() {
  const actor = await requireModulePage("academics", "VIEW");
  const header = (
    <PageHeader
      title="Marks upload"
      description="Upload marks from Excel or CSV. Imported marks stay as drafts until published."
      breadcrumbs={[{ label: "Academic Records", href: "/academics" }, { label: "Marks upload" }]}
        actions={<HelpHint to="academicsImport" />}
    />
  );
  let data: [Awaited<ReturnType<typeof listExaminations>>, Awaited<ReturnType<typeof listMarksImports>>];
  try {
    data = await Promise.all([listExaminations(actor), listMarksImports(actor)]);
  } catch (err) {
    if (err instanceof AppError && err.status === 403) {
      return (
        <>
          {header}
          <EmptyState icon={ShieldAlert} title="You cannot upload marks" description="Marks are uploaded by examination staff and administrators within their department." />
        </>
      );
    }
    throw err;
  }
  return (
    <>
      {header}
      <MarksUploadWizard examinations={data[0]} imports={data[1]} />
    </>
  );
}
