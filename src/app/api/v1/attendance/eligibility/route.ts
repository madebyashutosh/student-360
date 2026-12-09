import { z } from "zod";
import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { attendanceFilterSchema, exportEligibilityCsv, getEligibilityReport } from "@/modules/attendance";

const querySchema = attendanceFilterSchema.extend({
  view: z.enum(["subject", "semester"]).default("subject"),
  format: z.enum(["json", "csv"]).default("json"),
});

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  const { view, format, ...filters } = parse(querySchema, Object.fromEntries(new URL(request.url).searchParams));
  if (format === "csv") {
    const file = await exportEligibilityCsv(actor, filters, view);
    return new Response(file.body, {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${file.fileName}"`, "Cache-Control": "no-store" },
    });
  }
  return ok(await getEligibilityReport(actor, filters, view));
});
