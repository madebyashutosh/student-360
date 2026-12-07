import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { requirePageActor } from "@/modules/access";
import { FALLBACK_HOME, homeForRoles } from "@/modules/access/shared";

export default async function AccessDeniedPage() {
  const actor = await requirePageActor();
  const home = homeForRoles(actor.roles);
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-16 text-center">
      <ShieldAlert className="size-8 text-muted-foreground" aria-hidden />
      <h1 className="text-xl font-bold">You don&apos;t have access to this page</h1>
      <p className="text-sm text-muted-foreground">
        Your role does not include permission for this area, or the module is currently disabled. Contact an
        administrator if you believe this is a mistake.
      </p>
      {home !== FALLBACK_HOME && (
        <Button asChild>
          <Link href={home}>Go to my dashboard</Link>
        </Button>
      )}
    </div>
  );
}
