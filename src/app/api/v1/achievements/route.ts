import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { achievementCreateSchema, achievementListSchema, achievementSubmitSchema, createAchievement, listAchievements, submitAchievement } from "@/modules/events";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await listAchievements(actor, parse(achievementListSchema, Object.fromEntries(new URL(request.url).searchParams))));
});

// Students submit for themselves; staff record on behalf of a named student. The service enforces the rest.
export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  const body = await readJson(request);
  if (actor.roles.includes("STUDENT")) return ok(await submitAchievement(actor, parse(achievementSubmitSchema, body)), { status: 201 });
  return ok(await createAchievement(actor, parse(achievementCreateSchema, body)), { status: 201 });
});
