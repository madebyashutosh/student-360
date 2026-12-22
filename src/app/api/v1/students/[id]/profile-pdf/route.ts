import { z } from "zod";
import { requireActor } from "@/lib/auth/session";
import { handle, parse } from "@/lib/errors/http";
import { getProfileReport, renderProfilePdf, reportFileName } from "@/modules/profile-report";

/** Streams the student's profile as a PDF. Authorization happens in the services that supply each section. */
export const GET = handle(async (_request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const actor = await requireActor();
  const { id } = parse(z.object({ id: z.string().uuid() }), await params);
  const report = await getProfileReport(actor, id);
  const bytes = await renderProfilePdf(report);
  return new Response(Buffer.from(bytes), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="${reportFileName(report.student.name, report.student.institutionalId)}"`,
      "cache-control": "private, no-store",
    },
  });
});
