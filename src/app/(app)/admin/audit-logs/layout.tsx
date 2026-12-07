import { requireModulePage } from "@/modules/access";

// Runs before the streamed loading state so unauthorized requests get a real redirect.
// The page still calls its own guard, because layouts are not re-run on client navigation.
export default async function AuditLogsLayout({ children }: { children: React.ReactNode }) {
  await requireModulePage("audit-logs", "VIEW");
  return children;
}
