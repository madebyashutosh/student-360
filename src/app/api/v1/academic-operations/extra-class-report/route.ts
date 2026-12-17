import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { filterSchema, getExtraClassReport, pageSchema } from "@/modules/academic-operations";

/** Extra classes only: totals, subject / section / faculty breakdown and a paged list with reasons. */
export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const { page, pageSize } = parse(pageSchema, params);
  return ok(await getExtraClassReport(actor, parse(filterSchema, params), { page, pageSize }));
});
