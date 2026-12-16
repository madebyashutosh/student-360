import { z } from "zod";
import { handle, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { buildCalendarImportTemplate } from "@/modules/academic-operations";

export const runtime = "nodejs";

export const GET = handle(async (request: Request, ctx: RouteContext<"/api/v1/academic-operations/calendars/[id]/imports/template">) => {
  const actor = await requireActor();
  const { sectionId } = parse(z.object({ sectionId: z.string().uuid().optional() }), Object.fromEntries(new URL(request.url).searchParams));
  const file = await buildCalendarImportTemplate(actor, (await ctx.params).id, sectionId);
  return new Response(new Uint8Array(file.body), {
    headers: { "Content-Type": file.contentType, "Content-Disposition": `attachment; filename="${file.fileName}"`, "Cache-Control": "no-store" },
  });
});
