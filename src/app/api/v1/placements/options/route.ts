import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getPlacementOptions } from "@/modules/placements";

export const GET = handle(async () => ok(await getPlacementOptions(await requireActor())));
