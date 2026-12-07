import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { createUser, createUserSchema, listUsers } from "@/modules/users";

export const GET = handle(async () => {
  const actor = await requireActor();
  return ok(await listUsers(actor));
});

export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  const input = parse(createUserSchema, await readJson(request));
  return ok(await createUser(actor, input), { status: 201 });
});
