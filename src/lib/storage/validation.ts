import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";

export const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;

export const ALLOWED_CONTENT_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
] as const;

export const fileMetaSchema = z.object({
  contentType: z.enum(ALLOWED_CONTENT_TYPES),
  size: z.number().int().positive().max(MAX_FILE_SIZE_BYTES),
});

/** Validates declared type and size before any upload. Throws VALIDATION_ERROR. */
export function validateFile(meta: { contentType: string; size: number }) {
  const result = fileMetaSchema.safeParse(meta);
  if (!result.success) {
    throw AppError.validation(
      `File must be PDF/JPEG/PNG and at most ${MAX_FILE_SIZE_BYTES / 1024 / 1024} MB`,
      result.error.issues,
    );
  }
  return result.data;
}
