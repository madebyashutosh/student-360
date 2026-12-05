import { describe, expect, it } from "vitest";
import { validateFile } from "@/lib/storage/validation";
import { AppError } from "@/lib/errors/app-error";

describe("validateFile", () => {
  it("accepts allowed type within size", () => {
    expect(validateFile({ contentType: "application/pdf", size: 1000 }).size).toBe(1000);
  });
  it("rejects disallowed types and oversize files", () => {
    expect(() => validateFile({ contentType: "text/html", size: 10 })).toThrow(AppError);
    expect(() => validateFile({ contentType: "image/png", size: 6 * 1024 * 1024 })).toThrow(AppError);
  });
});
