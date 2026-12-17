import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { historyQuerySchema, listHistoryPage, pageSchema } from "@/modules/academic-operations";

/** The Change History: one line per event, filtered and paged in the database within the caller's scope. */
export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const { page, pageSize } = parse(pageSchema, params);
  return ok(await listHistoryPage(actor, parse(historyQuerySchema, params), { page, pageSize }));
});
