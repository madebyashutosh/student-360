import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { readImportRequest } from "@/lib/import/request";
import { commitStudentImport, previewStudentImport } from "@/modules/students";

export const runtime = "nodejs";

/** Multipart upload. mode=preview validates the whole file; mode=commit creates the listed rows. */
export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  const { mode, rows, file } = await readImportRequest(request);
  return ok(mode === "preview" ? await previewStudentImport(actor, file) : await commitStudentImport(actor, file, rows));
});
