import { SignOutButton } from "@/components/shared/sign-out-button";
import { getSession } from "@/lib/auth/session";

export default async function DashboardPage() {
  const session = await getSession();
  return (
    <main className="flex flex-1 flex-col gap-4 p-8">
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <p className="text-neutral-600">Signed in as {session?.user.email}</p>
      <div>
        <SignOutButton />
      </div>
    </main>
  );
}
