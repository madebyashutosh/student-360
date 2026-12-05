import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors/app-error";
import type { StorageService } from "./types";

const DEFAULT_SIGNED_URL_TTL = 60;

// One S3-compatible implementation for every environment:
// local = MinIO, production = Supabase Storage S3 endpoint. Only env differs.
function createClient(endpoint: string) {
  return new S3Client({
    endpoint,
    region: env.STORAGE_REGION,
    forcePathStyle: true, // required by MinIO and Supabase
    credentials: {
      accessKeyId: env.STORAGE_ACCESS_KEY,
      secretAccessKey: env.STORAGE_SECRET_KEY,
    },
  });
}

let client: S3Client | undefined;
let signingClient: S3Client | undefined;

const s3 = () => (client ??= createClient(env.STORAGE_ENDPOINT));
// Signing is offline; the public endpoint only matters when the app reaches
// storage through an internal hostname (e.g. Docker) the browser cannot resolve.
const signer = () =>
  (signingClient ??= env.STORAGE_PUBLIC_ENDPOINT
    ? createClient(env.STORAGE_PUBLIC_ENDPOINT)
    : s3());

function isNotFound(err: unknown) {
  return (
    err instanceof S3ServiceException &&
    (err.$metadata.httpStatusCode === 404 || err.name === "NotFound")
  );
}

export const s3Storage: StorageService = {
  async upload({ bucket, path, body, contentType }) {
    await s3().send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: path,
        Body: body,
        ContentType: contentType,
      }),
    );
    return { path };
  },

  async getSignedUrl(bucket, path, expiresInSeconds = DEFAULT_SIGNED_URL_TTL) {
    try {
      await s3().send(new HeadObjectCommand({ Bucket: bucket, Key: path }));
    } catch (err) {
      if (isNotFound(err)) throw AppError.notFound("File not found");
      throw err;
    }
    return getSignedUrl(
      signer(),
      new GetObjectCommand({ Bucket: bucket, Key: path }),
      { expiresIn: expiresInSeconds },
    );
  },

  async delete(bucket, path) {
    await s3().send(new DeleteObjectCommand({ Bucket: bucket, Key: path }));
  },

  async getMetadata(bucket, path) {
    try {
      const head = await s3().send(
        new HeadObjectCommand({ Bucket: bucket, Key: path }),
      );
      return {
        path,
        size: head.ContentLength ?? 0,
        contentType: head.ContentType ?? "application/octet-stream",
        updatedAt: head.LastModified ?? new Date(),
      };
    } catch (err) {
      if (isNotFound(err)) return null;
      throw err;
    }
  },
};
