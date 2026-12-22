import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getNotifications } from "@/modules/dashboard";

/** Pending work for the signed-in user (the Action Centre of their primary role), for the header bell. */
export const GET = handle(async () => ok(await getNotifications(await requireActor())));
