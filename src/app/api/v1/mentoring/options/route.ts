import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getMentoringOptions } from "@/modules/mentoring";

export const GET = handle(async () => ok(await getMentoringOptions(await requireActor())));
