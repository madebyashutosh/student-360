import { AppError } from "@/lib/errors/app-error";
import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { IMPORT_LIMITS } from "@/lib/import/types";
import { previewTeachingImport } from "@/modules/subjects";

export const runtime = "nodejs";

/** Multipart upload (file). Parses and validates only; nothing is saved. */
export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/subjects/[id]/teaching-plan/preview">) => {
  const actor = await requireActor();
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw AppError.validation("Upload the teaching plan as multipart form data");
  }
  const file = form.get("file");
  if (!(file instanceof File)) throw AppError.validation("Choose an Excel (.xlsx) file to upload");
  if (file.size === 0) throw AppError.validation("The file is empty");
  if (file.size > IMPORT_LIMITS.maxBytes) throw AppError.validation(`The file is larger than ${IMPORT_LIMITS.maxBytes / 1024 / 1024} MB`);
  return ok(await previewTeachingImport(actor, (await ctx.params).id, Buffer.from(await file.arrayBuffer())));
});
