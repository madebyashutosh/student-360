import { z } from "zod";
import { handle, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { buildMarksTemplate } from "@/modules/academics";

export const runtime = "nodejs";

const querySchema = z.object({
  examinationId: z.string().uuid("Select an examination"),
  format: z.enum(["csv", "xlsx"]).default("xlsx"),
});

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  const { examinationId, format } = parse(querySchema, Object.fromEntries(new URL(request.url).searchParams));
  const file = await buildMarksTemplate(actor, examinationId, format);
  return new Response(typeof file.body === "string" ? file.body : new Uint8Array(file.body), {
    headers: {
      "Content-Type": file.contentType,
      "Content-Disposition": `attachment; filename="${file.fileName}"`,
      "Cache-Control": "no-store",
    },
  });
});
