import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import { IMPORT_LIMITS } from "./types";

const fieldsSchema = z.object({
  mode: z.enum(["preview", "commit"]),
  rows: z
    .string()
    .optional()
    .transform((v, ctx) => {
      if (!v) return [];
      try {
        return z.array(z.number().int().min(2)).max(IMPORT_LIMITS.batchSize).parse(JSON.parse(v));
      } catch {
        ctx.addIssue({ code: "custom", message: `Send at most ${IMPORT_LIMITS.batchSize} row numbers per request` });
        return z.NEVER;
      }
    }),
});

export interface ImportRequest {
  mode: "preview" | "commit";
  rows: number[];
  file: Buffer;
}

/** Reads the multipart upload shared by every import endpoint and checks size and file signature. */
export async function readImportRequest(request: Request): Promise<ImportRequest> {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw AppError.validation("Upload the Excel file as multipart form data");
  }
  const fields = fieldsSchema.safeParse({ mode: form.get("mode"), rows: form.get("rows") ?? undefined });
  if (!fields.success) throw AppError.validation("Invalid import request", fields.error.issues);

  const file = form.get("file");
  if (!(file instanceof File)) throw AppError.validation("Choose an Excel (.xlsx) file to upload");
  if (!file.name.toLowerCase().endsWith(".xlsx")) throw AppError.validation("Only .xlsx files are supported");
  if (file.size === 0) throw AppError.validation("The file is empty");
  if (file.size > IMPORT_LIMITS.maxBytes) {
    throw AppError.validation(`The file is larger than ${IMPORT_LIMITS.maxBytes / 1024 / 1024} MB. Split it into smaller files.`);
  }
  const buffer = Buffer.from(await file.arrayBuffer());
  // .xlsx files are zip archives
  if (buffer[0] !== 0x50 || buffer[1] !== 0x4b) throw AppError.validation("This is not a valid .xlsx workbook");
  return { mode: fields.data.mode, rows: fields.data.rows, file: buffer };
}

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function xlsxResponse(data: Buffer | Uint8Array, filename: string) {
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": XLSX_MIME,
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
