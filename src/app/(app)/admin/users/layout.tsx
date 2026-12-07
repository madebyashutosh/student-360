import { requireModulePage } from "@/modules/access";

// Runs before the streamed loading state so unauthorized requests get a real redirect.
// Pages still call their own guard, because layouts are not re-run on client navigation.
export default async function UsersLayout({ children }: { children: React.ReactNode }) {
  await requireModulePage("user-management", "VIEW");
  return children;
}
