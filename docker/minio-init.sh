#!/bin/sh
# Idempotent local bucket + app-user provisioning for MinIO. Safe to re-run.
set -eu

mc alias set local http://minio:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null

for bucket in student-documents achievement-certificates placement-documents recognition-documents conduct-documents institutional-documents profile-photos; do
  mc mb --ignore-existing "local/$bucket"
  mc anonymous set none "local/$bucket" # private: no anonymous access
done

# Dedicated app credentials (not root). Re-adding an existing user updates its secret.
mc admin user add local "$STORAGE_ACCESS_KEY" "$STORAGE_SECRET_KEY"
mc admin policy attach local readwrite --user "$STORAGE_ACCESS_KEY" 2>/dev/null || true

echo "MinIO provisioning complete."
