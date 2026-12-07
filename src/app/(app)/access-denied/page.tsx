import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { sanitizeCallbackUrl } from "@/lib/auth/callback-url";
import { moduleKeyForPath, requirePageActor } from "@/modules/access";
import { MODULE_BY_KEY } from "@/modules/access/registry";
import { FALLBACK_HOME, homeForRoles } from "@/modules/access/shared";

export default async function AccessDeniedPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const actor = await requirePageActor();
  const { from } = await searchParams;
  const home = homeForRoles(actor.roles);

  // Only the module name is disclosed; never which roles hold the permission.
  const path = sanitizeCallbackUrl(from)?.split(/[?#]/)[0];
  const moduleKey = path ? moduleKeyForPath(path) : undefined;
  const moduleName = moduleKey ? MODULE_BY_KEY.get(moduleKey)?.name : undefined;

  return (
    <div className="mx-auto flex max-w-lg flex-col items-center gap-3 py-16 text-center">
      <ShieldAlert className="size-8 text-muted-foreground" aria-hidden />
      <h1 className="text-xl font-bold">You don&apos;t have access to this page</h1>
      {moduleName && <p className="text-sm font-medium">You tried to open: {moduleName}</p>}
      <p className="text-sm text-muted-foreground">
        Your role does not include permission for this area, or the module is currently disabled. Contact an
        administrator if you believe this is a mistake, and tell them what you were trying to do.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        {home !== FALLBACK_HOME && (
          <Button asChild>
            <Link href={home}>Go to my dashboard</Link>
          </Button>
        )}
        <Button asChild variant="outline">
          <Link href="/help/my-access">See my access</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/help/faq#faq-3">Why can&apos;t I access a module?</Link>
        </Button>
      </div>
    </div>
  );
}
