import { AppError } from "@/lib/errors/app-error";
import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { CALENDAR_IMPORT_LIMITS, importPreviewContextSchema, previewCalendarImport } from "@/modules/academic-operations";

export const runtime = "nodejs";

/** Multipart upload: file and an optional sectionId the workbook must be for. Nothing is saved but the preview. */
export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/academic-operations/calendars/[id]/imports/preview">) => {
  const actor = await requireActor();
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw AppError.validation("Upload the calendar file as multipart form data");
  }
  const context = parse(importPreviewContextSchema, { sectionId: form.get("sectionId") || undefined });
  const file = form.get("file");
  if (!(file instanceof File)) throw AppError.validation("Choose an Excel (.xlsx) file to upload");
  if (file.size > CALENDAR_IMPORT_LIMITS.maxBytes) throw AppError.validation(`The file is larger than ${CALENDAR_IMPORT_LIMITS.maxBytes / 1024 / 1024} MB`);
  return ok(await previewCalendarImport(actor, (await ctx.params).id, context, file.name, Buffer.from(await file.arrayBuffer())));
});
