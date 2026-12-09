import { AppError } from "@/lib/errors/app-error";
import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { ATTENDANCE_IMPORT_LIMITS, importContextSchema, previewAttendanceImport } from "@/modules/attendance";

export const runtime = "nodejs";

/** Multipart upload: academicYear, semester, batchId, divisionId and file. Nothing is saved. */
export const POST = handle(async (request: Request) => {
  const actor = await requireActor();
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw AppError.validation("Upload the attendance file as multipart form data");
  }
  const ctx = parse(importContextSchema, Object.fromEntries(["academicYear", "semester", "batchId", "divisionId"].map((k) => [k, form.get(k)])));
  const file = form.get("file");
  if (!(file instanceof File)) throw AppError.validation("Choose an Excel (.xlsx) or CSV file to upload");
  if (file.size === 0) throw AppError.validation("The file is empty");
  if (file.size > ATTENDANCE_IMPORT_LIMITS.maxBytes) {
    throw AppError.validation(`The file is larger than ${ATTENDANCE_IMPORT_LIMITS.maxBytes / 1024 / 1024} MB. Split it into smaller files.`);
  }
  return ok(await previewAttendanceImport(actor, ctx, file.name, Buffer.from(await file.arrayBuffer())));
});
