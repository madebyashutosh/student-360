import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { storage } from "@/lib/storage";
import { AppError } from "@/lib/errors/app-error";

// Needs the local stack (`npm run infra:up`) and storage variables in .env.
const configured = !!process.env.STORAGE_ENDPOINT;

describe.skipIf(!configured)("StorageService (S3-compatible)", () => {
  const bucket = "student-documents";
  const path = `tests/${randomUUID()}.pdf`;
  const body = Buffer.from("%PDF-1.4 test");

  it("uploads, reads metadata, signs a URL and deletes", async () => {
    await storage.upload({ bucket, path, body, contentType: "application/pdf" });

    const meta = await storage.getMetadata(bucket, path);
    expect(meta).toMatchObject({ size: body.length, contentType: "application/pdf" });

    const url = await storage.getSignedUrl(bucket, path, 30);
    const signed = await fetch(url);
    expect(signed.status).toBe(200);
    expect(Buffer.from(await signed.arrayBuffer()).equals(body)).toBe(true);

    // Buckets are private: the same object without a signature is refused.
    const anonymous = await fetch(url.split("?")[0]);
    expect(anonymous.status).toBe(403);

    await storage.delete(bucket, path);
    expect(await storage.getMetadata(bucket, path)).toBeNull();
  });

  it("refuses to sign URLs for missing objects", async () => {
    await expect(
      storage.getSignedUrl(bucket, `tests/${randomUUID()}.pdf`),
    ).rejects.toBeInstanceOf(AppError);
  });
});
