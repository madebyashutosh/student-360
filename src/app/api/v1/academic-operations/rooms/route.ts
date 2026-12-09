import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { listRooms, roomSchema, saveRoom } from "@/modules/academic-operations";

export const GET = handle(async () => ok(await listRooms(await requireActor())));

export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await saveRoom(actor, parse(roomSchema, await readJson(request))), { status: 201 });
});
