import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getEventsOptions } from "@/modules/events";

export const GET = handle(async () => ok(await getEventsOptions(await requireActor())));
