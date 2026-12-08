import { handle } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { xlsxResponse } from "@/lib/import/request";
import { buildUserTemplate } from "@/modules/users";

export const runtime = "nodejs";

export const GET = handle(async () => {
  const actor = await requireActor();
  return xlsxResponse(await buildUserTemplate(actor), "users-import-template.xlsx");
});
