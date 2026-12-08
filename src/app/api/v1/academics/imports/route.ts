import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { listMarksImports, MARKS_IMPORT_LIMITS, stageMarksImport } from "@/modules/academics";

export const runtime = "nodejs";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  const { examinationId } = parse(z.object({ examinationId: z.string().uuid().optional() }), Object.fromEntries(new URL(request.url).searchParams));
  return ok(await listMarksImports(actor, examinationId));
});

/** Multipart upload (examinationId + file). Stages the file; nothing is imported yet. */
export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw AppError.validation("Upload the marks file as multipart form data");
  }
  const { examinationId } = parse(z.object({ examinationId: z.string().uuid("Select an examination") }), { examinationId: form.get("examinationId") });
  const file = form.get("file");
  if (!(file instanceof File)) throw AppError.validation("Choose an Excel (.xlsx) or CSV file to upload");
  if (file.size === 0) throw AppError.validation("The file is empty");
  if (file.size > MARKS_IMPORT_LIMITS.maxBytes) {
    throw AppError.validation(`The file is larger than ${MARKS_IMPORT_LIMITS.maxBytes / 1024 / 1024} MB. Split it into smaller files.`);
  }
  return ok(await stageMarksImport(actor, examinationId, file.name, Buffer.from(await file.arrayBuffer())), { status: 201 });
});
