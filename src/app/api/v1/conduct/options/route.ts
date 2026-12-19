import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getConductOptions } from "@/modules/conduct";

export const GET = handle(async () => ok(await getConductOptions(await requireActor())));
