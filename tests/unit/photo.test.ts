import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors/app-error";
import { initialsOf } from "@/components/shared/user-avatar";
import { processProfilePhoto } from "@/modules/users/photo";

const img = (w: number, h: number, format: "jpeg" | "png" | "webp" | "gif" = "jpeg") =>
  sharp({ create: { width: w, height: h, channels: 3, background: "#789" } })
    .toFormat(format)
    .toBuffer();

describe("profile photo processing", () => {
  it.each(["jpeg", "png", "webp"] as const)("accepts %s and outputs a 512px webp plus 128px thumbnail", async (format) => {
    const { full, thumb } = await processProfilePhoto(await img(600, 400, format));
    const f = await sharp(full).metadata();
    const t = await sharp(thumb).metadata();
    expect([f.format, f.width, f.height]).toEqual(["webp", 512, 512]);
    expect([t.width, t.height]).toEqual([128, 128]);
  });

  it("accepts the exact minimum and maximum sides", async () => {
    await expect(processProfilePhoto(await img(256, 256))).resolves.toBeDefined();
    await expect(processProfilePhoto(await img(1024, 1024))).resolves.toBeDefined();
  });

  it("rejects images that are too small or too large", async () => {
    await expect(processProfilePhoto(await img(255, 400))).rejects.toBeInstanceOf(AppError);
    await expect(processProfilePhoto(await img(1025, 600))).rejects.toBeInstanceOf(AppError);
  });

  it("rejects non-images regardless of what the client claims", async () => {
    await expect(processProfilePhoto(Buffer.from("<?php echo 1; ?>"))).rejects.toBeInstanceOf(AppError);
    await expect(processProfilePhoto(Buffer.from("MZ\x90\x00 fake.exe.jpg"))).rejects.toBeInstanceOf(AppError);
  });

  it("rejects unsupported image formats such as GIF", async () => {
    await expect(processProfilePhoto(await img(400, 400, "gif"))).rejects.toBeInstanceOf(AppError);
  });

  it("rejects empty and oversized files", async () => {
    await expect(processProfilePhoto(Buffer.alloc(0))).rejects.toBeInstanceOf(AppError);
    await expect(processProfilePhoto(Buffer.alloc(5 * 1024 * 1024 + 1))).rejects.toBeInstanceOf(AppError);
  });

  it("strips metadata from the output", async () => {
    const withExif = await sharp(await img(400, 400)).withExif({ IFD0: { Copyright: "secret" } }).jpeg().toBuffer();
    const { full } = await processProfilePhoto(withExif);
    expect((await sharp(full).metadata()).exif).toBeUndefined();
  });
});

describe("avatar fallback", () => {
  it("derives initials from the name", () => {
    expect(initialsOf("Asha Verma")).toBe("AV");
    expect(initialsOf("Cher")).toBe("C");
    expect(initialsOf("  ")).not.toBe("");
  });
});
