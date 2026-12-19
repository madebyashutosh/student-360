import { AppError } from "@/lib/errors/app-error";
import { MAX_FILE_SIZE_BYTES } from "./validation";

export interface UploadFile {
  bytes: Buffer;
  contentType: string;
  fileName: string;
}

export interface MultipartForm {
  fields: Record<string, string>;
  files: UploadFile[];
}

// Multipart framing and text fields add a little to the files themselves.
const OVERHEAD = 128 * 1024;
const tooLarge = () => AppError.validation(`Each file must be ${MAX_FILE_SIZE_BYTES / 1024 / 1024} MB or smaller`);

/** Reads the body but aborts as soon as it exceeds the limit, whatever Content-Length claims. */
async function readCapped(request: Request, limit: number): Promise<Buffer> {
  if (Number(request.headers.get("content-length") ?? "0") > limit) throw tooLarge();
  if (!request.body) throw AppError.validation("No file received");
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw tooLarge();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/**
 * Parses a multipart request into text fields and `file` parts, with a hard cap on the total body. Type, size and
 * signature checks happen in the owning service, which also authorizes before anything is stored.
 */
export async function readMultipart(request: Request, { maxFiles = 1 }: { maxFiles?: number } = {}): Promise<MultipartForm> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.startsWith("multipart/form-data")) throw AppError.validation("Send the request as multipart form data");
  const body = await readCapped(request, MAX_FILE_SIZE_BYTES * maxFiles + OVERHEAD);
  const form = await new Request(request.url, { method: "POST", headers: { "content-type": contentType }, body: new Uint8Array(body) })
    .formData()
    .catch(() => {
      throw AppError.validation("The upload could not be read");
    });
  const fields: Record<string, string> = {};
  const files: UploadFile[] = [];
  for (const [key, value] of form.entries()) {
    if (typeof value === "string") fields[key] = value;
    else if (key === "file" && value.size > 0) files.push({ bytes: Buffer.from(await value.arrayBuffer()), contentType: value.type, fileName: value.name });
  }
  if (files.length > maxFiles) throw AppError.validation(`At most ${maxFiles} file${maxFiles === 1 ? "" : "s"} can be sent at once`);
  return { fields, files };
}

/** Single-file convenience: the form must carry exactly one non-empty `file`. */
export async function readSingleUpload(request: Request): Promise<{ file: UploadFile; fields: Record<string, string> }> {
  const { files, fields } = await readMultipart(request, { maxFiles: 1 });
  if (files.length !== 1) throw AppError.validation("No file received");
  return { file: files[0], fields };
}
