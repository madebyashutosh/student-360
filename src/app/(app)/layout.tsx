import { AppShell } from "@/components/layout/app-shell";
import { listDemoTargets } from "@/lib/auth/demo-switch";
import { getNavigation, requirePageActor } from "@/modules/access";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const actor = await requirePageActor();
  const [nav, demoTargets] = await Promise.all([getNavigation(actor), listDemoTargets(actor.email)]);
  return (
    <AppShell user={{ name: actor.name ?? null, email: actor.email ?? "", image: actor.image ?? null }} nav={nav} demoTargets={demoTargets}>
      {children}
    </AppShell>
  );
}
