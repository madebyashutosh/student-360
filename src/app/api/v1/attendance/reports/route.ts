import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { exportReportCsv, getAttendanceReport, reportQuerySchema } from "@/modules/attendance";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  const { groupBy, format, ...filters } = parse(reportQuerySchema, Object.fromEntries(new URL(request.url).searchParams));
  if (format === "csv") {
    const file = await exportReportCsv(actor, filters, groupBy);
    return new Response(file.body, {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${file.fileName}"`, "Cache-Control": "no-store" },
    });
  }
  return ok(await getAttendanceReport(actor, filters, groupBy));
});
