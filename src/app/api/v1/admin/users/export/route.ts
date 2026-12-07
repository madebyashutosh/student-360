import { handle, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { exportUsers, exportUsersSchema } from "@/modules/users";

export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  const { ids } = parse(exportUsersSchema, await readJson(request));
  const csv = await exportUsers(actor, ids);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="users.csv"',
      "Cache-Control": "no-store",
    },
  });
});
