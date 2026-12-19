import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getRecognitionOptions } from "@/modules/recognition";

export const GET = handle(async () => ok(await getRecognitionOptions(await requireActor())));
