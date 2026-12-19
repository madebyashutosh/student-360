import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { listMyCases } from "@/modules/conduct";

// The student's own matters that the institution has shared with them. Staff use /conduct/cases.
export const GET = handle(async () => ok(await listMyCases(await requireActor())));
