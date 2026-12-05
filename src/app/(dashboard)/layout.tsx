import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { getSession } from "@/lib/auth/session";

// Server-side session validation for every dashboard page.
export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  return (
    <AppShell user={{ name: session.user.name, email: session.user.email }}>{children}</AppShell>
  );
}
