import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { auditQuerySchema, listAuditLogs } from "@/modules/audit";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  const query = parse(auditQuerySchema, Object.fromEntries(new URL(request.url).searchParams));
  const { items, total, paging } = await listAuditLogs(actor, query);
  return ok(items, { meta: { total, page: paging.page, pageSize: query.pageSize, pageCount: paging.pageCount } });
});
