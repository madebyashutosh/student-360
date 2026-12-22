import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { storage } from "@/lib/storage";
import { authorizeStudentRead, authorizeStudentWrite, canAccessModule } from "@/modules/access";
import { recordAudit } from "@/modules/audit";
import { PHOTO_RULES } from "./photo-rules";

const BUCKET = "profile-photos" as const;
const ALLOWED_FORMATS = new Set(["jpeg", "png", "webp"]);

export interface ProcessedPhoto {
  full: Buffer;
  thumb: Buffer;
}

/**
 * Validates the real image content (never the extension or declared type), then re-encodes it.
 * Re-encoding to a square WebP strips EXIF/location data and any payload hidden in the original file.
 */
export async function processProfilePhoto(input: Buffer): Promise<ProcessedPhoto> {
  if (input.byteLength === 0) throw AppError.validation("The file is empty");
  if (input.byteLength > PHOTO_RULES.maxBytes) throw AppError.validation("The photo must be 5 MB or smaller");

  // Header-only read; the pixel limit stops decompression bombs before any decode happens.
  const meta = await sharp(input, { limitInputPixels: PHOTO_RULES.maxDimension * PHOTO_RULES.maxDimension * 4 })
    .metadata()
    .catch(() => null);
  if (!meta) throw AppError.validation("This file is not a valid image. Upload a JPEG, PNG or WebP photo.");
  if (!meta.format || !ALLOWED_FORMATS.has(meta.format)) {
    throw AppError.validation("Unsupported image type. Upload a JPEG, PNG or WebP photo.");
  }
  const { width = 0, height = 0 } = meta;
  if (width < PHOTO_RULES.minDimension || height < PHOTO_RULES.minDimension) {
    throw AppError.validation(`The photo must be at least ${PHOTO_RULES.minDimension} × ${PHOTO_RULES.minDimension} px`);
  }
  if (width > PHOTO_RULES.maxDimension || height > PHOTO_RULES.maxDimension) {
    throw AppError.validation(`The photo must be at most ${PHOTO_RULES.maxDimension} × ${PHOTO_RULES.maxDimension} px`);
  }

  try {
    const square = (size: number) =>
      sharp(input).rotate().resize(size, size, { fit: "cover", position: "attention" }).webp({ quality: 85 }).toBuffer();
    const [full, thumb] = await Promise.all([square(PHOTO_RULES.outputDimension), square(PHOTO_RULES.thumbDimension)]);
    return { full, thumb };
  } catch {
    throw AppError.validation("This image could not be processed. Try a different photo.");
  }
}

/** Authenticated URL (not a storage URL). The version suffix busts caches when the photo changes. */
export const photoUrl = (userId: string, version: string) => `/api/v1/users/${userId}/photo?v=${version}`;

const fullKey = (base: string) => `${base}.webp`;
const thumbKey = (base: string) => `${base}-thumb.webp`;

async function deleteObjects(base: string | null | undefined) {
  if (!base) return;
  // Best effort: an orphaned object is harmless, a failed replace/remove is not.
  await Promise.allSettled([storage.delete(BUCKET, fullKey(base)), storage.delete(BUCKET, thumbKey(base))]);
}

type Target = { id: string; email: string; isStudent: boolean };

async function loadTarget(userId: string): Promise<Target & { photoKey: string | null }> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, roles: { select: { role: true } }, profile: { select: { photoKey: true } } },
  });
  if (!user) throw AppError.notFound("User not found");
  return {
    id: user.id,
    email: user.email,
    isStudent: user.roles.some((r) => r.role === "STUDENT"),
    photoKey: user.profile?.photoKey ?? null,
  };
}

/** Own photo, or someone else's with account-management rights (students' photos also via student-management rights). */
async function authorizeWrite(actor: Actor, target: Target) {
  if (actor.userId === target.id) return;
  if (await canAccessModule(actor, "user-management", "EDIT")) return;
  if (target.isStudent) {
    await authorizeStudentWrite(actor, target.id);
    return;
  }
  throw AppError.forbidden();
}

export async function setProfilePhoto(actor: Actor, userId: string, bytes: Buffer): Promise<{ image: string }> {
  const target = await loadTarget(userId);
  await authorizeWrite(actor, target);
  const { full, thumb } = await processProfilePhoto(bytes);

  const base = `users/${userId}/${randomUUID()}`;
  await storage.upload({ bucket: BUCKET, path: fullKey(base), body: full, contentType: "image/webp" });
  await storage.upload({ bucket: BUCKET, path: thumbKey(base), body: thumb, contentType: "image/webp" });

  const image = photoUrl(userId, base.slice(-8));
  try {
    await prisma.$transaction(async (tx) => {
      await tx.userProfile.upsert({
        where: { userId },
        create: { userId, photoKey: base },
        update: { photoKey: base },
      });
      await tx.user.update({ where: { id: userId }, data: { image } });
      await recordAudit(tx, {
        actor: { id: actor.userId, label: actor.email },
        action: target.photoKey ? "USER_PHOTO_REPLACED" : "USER_PHOTO_UPLOADED",
        targetType: "USER",
        targetId: userId,
        targetLabel: target.email,
        summary: `${target.photoKey ? "Replaced" : "Uploaded"} profile photo for ${target.email}`,
      });
    });
  } catch (err) {
    await deleteObjects(base);
    throw err;
  }
  await deleteObjects(target.photoKey);
  return { image };
}

export async function removeProfilePhoto(actor: Actor, userId: string): Promise<void> {
  const target = await loadTarget(userId);
  await authorizeWrite(actor, target);
  if (!target.photoKey) return;
  await prisma.$transaction(async (tx) => {
    await tx.userProfile.update({ where: { userId }, data: { photoKey: null } });
    await tx.user.update({ where: { id: userId }, data: { image: null } });
    await recordAudit(tx, {
      actor: { id: actor.userId, label: actor.email },
      action: "USER_PHOTO_REMOVED",
      targetType: "USER",
      targetId: userId,
      targetLabel: target.email,
      summary: `Removed profile photo for ${target.email}`,
    });
  });
  await deleteObjects(target.photoKey);
}

/**
 * Short-lived signed URL for a user's photo. Staff photos are visible to every signed-in user;
 * a student's photo only to that student and to staff who may view that student's record.
 */
export async function getPhotoSignedUrl(actor: Actor, userId: string, size: "full" | "thumb"): Promise<string> {
  const target = await loadTarget(userId);
  if (!target.photoKey) throw AppError.notFound("No photo");
  if (target.isStudent && actor.userId !== userId) {
    await authorizeStudentRead(actor, userId);
  }
  const key = size === "thumb" ? thumbKey(target.photoKey) : fullKey(target.photoKey);
  return storage.getSignedUrl(BUCKET, key, 120);
}

/** The photo as a JPEG (PDF-embeddable), under the same access rule as the signed URL. Null when there is none or it cannot be read. */
export async function getPhotoJpeg(actor: Actor, userId: string): Promise<Buffer | null> {
  try {
    const url = await getPhotoSignedUrl(actor, userId, "full");
    const response = await fetch(url);
    if (!response.ok) return null;
    return await sharp(Buffer.from(await response.arrayBuffer())).flatten({ background: "#ffffff" }).jpeg({ quality: 85 }).toBuffer();
  } catch (error) {
    if (error instanceof AppError && error.code === "FORBIDDEN") throw error;
    return null;
  }
}
