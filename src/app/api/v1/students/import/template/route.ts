import { handle } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { xlsxResponse } from "@/lib/import/request";
import { buildStudentTemplate } from "@/modules/students";

export const runtime = "nodejs";

export const GET = handle(async () => {
  const actor = await requireActor();
  return xlsxResponse(await buildStudentTemplate(actor), "students-import-template.xlsx");
});
