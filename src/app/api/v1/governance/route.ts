import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getGovernanceOverview } from "@/modules/verification";

export const GET = handle(async () => ok(await getGovernanceOverview(await requireActor())));
