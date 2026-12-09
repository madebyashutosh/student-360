import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getFilterOptions } from "@/modules/academic-operations";

export const GET = handle(async () => ok(await getFilterOptions(await requireActor())));
