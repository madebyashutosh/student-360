import { AppError } from "@/lib/errors/app-error";
import { MAX_FILE_SIZE_BYTES } from "@/lib/storage";
import { documentKindSchema } from "./schemas";
import type { UploadFile } from "./documents";
import type { EventDocumentKind } from "./shared";

// Multipart framing adds a little to the file itself.
const BODY_LIMIT = MAX_FILE_SIZE_BYTES + 64 * 1024;
const TOO_LARGE = `The file must be ${MAX_FILE_SIZE_BYTES / 1024 / 1024} MB or smaller`;

/** Reads the body but aborts as soon as it exceeds the limit, whatever Content-Length claims. */
async function readCapped(request: Request): Promise<Buffer> {
  if (Number(request.headers.get("content-length") ?? "0") > BODY_LIMIT) throw AppError.validation(TOO_LARGE);
  if (!request.body) throw AppError.validation("No file received");
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > BODY_LIMIT) {
      await reader.cancel();
      throw AppError.validation(TOO_LARGE);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/** Parses a multipart upload with a `file` and an optional `kind`. Type and signature checks happen in the service. */
export async function readUpload(request: Request): Promise<{ kind: EventDocumentKind; file: UploadFile }> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.startsWith("multipart/form-data")) throw AppError.validation("Upload the file as multipart form data");
  const form = await new Request(request.url, { method: "POST", headers: { "content-type": contentType }, body: new Uint8Array(await readCapped(request)) })
    .formData()
    .catch(() => {
      throw AppError.validation("The upload could not be read");
    });
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) throw AppError.validation("No file received");
  const kind = documentKindSchema.safeParse(form.get("kind") ?? "OTHER");
  if (!kind.success) throw AppError.validation("Unknown document type");
  return { kind: kind.data, file: { bytes: Buffer.from(await file.arrayBuffer()), contentType: file.type, fileName: file.name } };
}
