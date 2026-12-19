export type StorageBucket =
  | "student-documents"
  | "achievement-certificates"
  | "placement-documents"
  | "recognition-documents"
  | "conduct-documents"
  | "institutional-documents"
  | "profile-photos";

export interface UploadInput {
  bucket: StorageBucket;
  /** e.g. `students/<studentUuid>/<documentUuid>.pdf`. Never use user-supplied names. */
  path: string;
  body: Buffer | Uint8Array | Blob;
  contentType: string;
}

export interface StoredObjectMetadata {
  path: string;
  size: number;
  contentType: string;
  updatedAt: Date;
}

/**
 * Storage port. Business modules depend only on this interface.
 * Callers MUST authorize before calling upload/getSignedUrl/delete.
 */
export interface StorageService {
  upload(input: UploadInput): Promise<{ path: string }>;
  getSignedUrl(
    bucket: StorageBucket,
    path: string,
    expiresInSeconds?: number,
  ): Promise<string>;
  delete(bucket: StorageBucket, path: string): Promise<void>;
  getMetadata(
    bucket: StorageBucket,
    path: string,
  ): Promise<StoredObjectMetadata | null>;
}
