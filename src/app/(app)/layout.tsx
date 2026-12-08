import { AppShell } from "@/components/layout/app-shell";
import { getNavigation, requirePageActor } from "@/modules/access";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const actor = await requirePageActor();
  const nav = await getNavigation(actor);
  return (
    <AppShell user={{ name: actor.name ?? null, email: actor.email ?? "", image: actor.image ?? null }} nav={nav}>
      {children}
    </AppShell>
  );
}
