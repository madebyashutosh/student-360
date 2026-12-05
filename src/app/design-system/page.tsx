import type { Metadata } from "next";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/shared/page-header";
import { getOptionalUser } from "./user";
import { DesignSystemPreview } from "./preview";

export const metadata: Metadata = { title: "Design system · Student 360" };

export default async function DesignSystemPage() {
  const user = await getOptionalUser();
  return (
    <AppShell user={user}>
      <PageHeader
        title="Design system"
        description="Live reference for Student 360 UI: tokens and shared components. All data on this page is illustrative."
        breadcrumbs={[{ label: "Reference" }, { label: "Design system" }]}
      />
      <DesignSystemPreview />
    </AppShell>
  );
}
