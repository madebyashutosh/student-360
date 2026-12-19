# File Storage

Files live in S3-compatible object storage behind `StorageService` (`src/lib/storage`): `upload`, `getSignedUrl`, `delete`, `getMetadata`. There is **one** implementation (`s3-storage.ts`, `@aws-sdk/client-s3` + presigner, path-style addressing). The environment decides the provider; business code never knows which.

```
Local:       Next.js → MinIO (Docker)
Production:  Next.js → Supabase Storage (S3 protocol)
```

| Variable | Local (MinIO) | Production (Supabase) |
|---|---|---|
| `STORAGE_ENDPOINT` | `http://localhost:9100` | `https://<project-ref>.storage.supabase.co/storage/v1/s3` |
| `STORAGE_REGION` | `us-east-1` | the project's region |
| `STORAGE_ACCESS_KEY` / `STORAGE_SECRET_KEY` | app user created by `minio-init` | S3 keys from Dashboard → Storage → S3 Connection |
| `STORAGE_PUBLIC_ENDPOINT` | only if the app reaches MinIO via an internal host (the compose `app` service sets it) | not needed |

Credentials are read only through `@/lib/env` on the server; never use `NEXT_PUBLIC_` for storage settings. Supabase S3 keys bypass RLS and have full access to all buckets, so keep them server-side. No Supabase Auth or Supabase database/JS client is used.

## Buckets (all private)

`student-documents`, `achievement-certificates`, `placement-documents`, `recognition-documents`, `conduct-documents`, `institutional-documents`, `profile-photos`. Names are fixed in code (`StorageBucket`). Key layout: `<entity>/<ownerUuid>/<documentUuid>.<ext>`, generated server-side. Placement documents are tracked in `PlacementDocument` and served only through `GET /api/v1/placement-documents/{id}` (see `docs/modules/placements.md`). Events & Achievements documents are tracked in `EventDocument` and served only through `GET /api/v1/event-documents/{id}` (see `docs/modules/events-and-achievements.md`).

- Local: created automatically (private, anonymous access off) by the idempotent `minio-init` service (`docker/minio-init.sh`).
- Production: create the same buckets in the Supabase dashboard with **Public bucket off**.

## Rules

1. Authorize first (`authorize()` with the owning resource), then upload or sign.
2. `validateFile()` enforces PDF/JPEG/PNG and ≤5 MB before upload (re-check actual bytes/type server-side when uploading).
3. Signed URLs are short-lived (default 60 s) and only issued for objects that exist; never store or expose permanent URLs.
4. Metadata (owner entity, bucket, path, size, type, uploader) lives in the `documents` module's table; the object store holds the file only.
5. Sensitive document access is audit-logged.

## Provider notes and limitations

- Operations used: `PutObject`, `HeadObject`, `GetObject` (presigned), `DeleteObject`. All are supported by MinIO and by Supabase's S3 endpoint.
- `upload` does not use conditional writes (`If-None-Match`) because support is not guaranteed on every provider; overwrite safety relies on UUID-generated keys.
- The local stack has been verified end to end (`tests/integration/storage.test.ts`). The Supabase configuration follows Supabase's documented S3 protocol but has **not** been exercised from this repository (no cloud project is used in development); run the same integration test once against a staging Supabase project before relying on it.
- MinIO image source: upstream `minio/minio` images were removed from Docker Hub/Quay in 2026, so `compose.yaml` pins the `pgsty/minio` fork (drop-in, same server and console). Revisit if a better-maintained option appears.
