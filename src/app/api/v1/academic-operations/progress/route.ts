import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { filterSchema, getProgressReport, pageSchema } from "@/modules/academic-operations";

/** Section-wise progress, or one section's subjects when `section` is given. Paged; scope applied server-side. */
export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const filter = parse(filterSchema, params);
  const { page, pageSize } = parse(pageSchema, params);
  return ok(await getProgressReport(actor, filter, { sectionId: filter.section, page, pageSize }));
});
