import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";

// Server-side session validation for every dashboard page.
export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  return <div className="flex flex-1 flex-col">{children}</div>;
}
