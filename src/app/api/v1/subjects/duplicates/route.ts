import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { findDuplicateCandidates } from "@/modules/subjects";

export const GET = handle(async () => ok(await findDuplicateCandidates(await requireActor())));
