# File Storage

Supabase Storage is used **only** for files, behind `StorageService` (`src/lib/storage`): `upload`, `getSignedUrl`, `delete`, `getMetadata`. Implementation: `supabase-storage.ts` using the service-role key (server-side only). No Supabase Auth or DB client.

## Buckets (all private)

`student-documents`, `achievement-certificates`, `placement-documents`, `institutional-documents`. Path layout: `<entity>/<ownerUuid>/<documentUuid>.<ext>`, generated server-side.

## Rules

1. Authorize first (`authorize()` with the owning resource), then upload or sign.
2. `validateFile()` enforces PDF/JPEG/PNG and ≤5 MB before upload (re-check actual bytes/type server-side when uploading).
3. Signed URLs are short-lived (default 60s); never store or expose permanent URLs.
4. Metadata (owner entity, bucket, path, size, type, uploader) lives in the `documents` module's table; the object is the file only.
5. Sensitive document access is audit-logged.

## Supabase setup

Create the four private buckets in the Supabase dashboard (public = off). Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.
