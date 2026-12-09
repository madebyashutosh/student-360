import { z } from "zod";
import { handle, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { buildAttendanceTemplate } from "@/modules/attendance";

export const runtime = "nodejs";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  const { format } = parse(z.object({ format: z.enum(["csv", "xlsx"]).default("xlsx") }), Object.fromEntries(new URL(request.url).searchParams));
  const file = await buildAttendanceTemplate(actor, format);
  return new Response(typeof file.body === "string" ? file.body : new Uint8Array(file.body), {
    headers: { "Content-Type": file.contentType, "Content-Disposition": `attachment; filename="${file.fileName}"`, "Cache-Control": "no-store" },
  });
});
