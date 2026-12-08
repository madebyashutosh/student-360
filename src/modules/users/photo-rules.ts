/** Profile photo limits. Client-safe: shared by the uploader UI and server validation. */
export const PHOTO_RULES = {
  maxBytes: 5 * 1024 * 1024,
  minDimension: 256,
  maxDimension: 1024,
  outputDimension: 512,
  thumbDimension: 128,
  mimeTypes: ["image/jpeg", "image/png", "image/webp"],
} as const;

export const PHOTO_ACCEPT = PHOTO_RULES.mimeTypes.join(",");
