import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors/app-error";
import type { StorageBucket, StorageService } from "./types";

const DEFAULT_SIGNED_URL_TTL = 60;

// Supabase is used ONLY for Storage. No auth, no database client usage.
let client: SupabaseClient | undefined;

function storage() {
  client ??= createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client.storage;
}

export const supabaseStorage: StorageService = {
  async upload({ bucket, path, body, contentType }) {
    const { error } = await storage()
      .from(bucket)
      .upload(path, body, { contentType, upsert: false });
    if (error) throw new Error(`Storage upload failed: ${error.message}`);
    return { path };
  },

  async getSignedUrl(bucket, path, expiresInSeconds = DEFAULT_SIGNED_URL_TTL) {
    const { data, error } = await storage()
      .from(bucket)
      .createSignedUrl(path, expiresInSeconds);
    if (error || !data) throw AppError.notFound("File not found");
    return data.signedUrl;
  },

  async delete(bucket, path) {
    const { error } = await storage().from(bucket).remove([path]);
    if (error) throw new Error(`Storage delete failed: ${error.message}`);
  },

  async getMetadata(bucket: StorageBucket, path) {
    const slash = path.lastIndexOf("/");
    const folder = slash === -1 ? "" : path.slice(0, slash);
    const name = path.slice(slash + 1);
    const { data, error } = await storage()
      .from(bucket)
      .list(folder, { search: name, limit: 1 });
    if (error) throw new Error(`Storage metadata failed: ${error.message}`);
    const file = data.find((f) => f.name === name);
    if (!file) return null;
    const meta = (file.metadata ?? {}) as { size?: number; mimetype?: string };
    return {
      path,
      size: meta.size ?? 0,
      contentType: meta.mimetype ?? "application/octet-stream",
      updatedAt: new Date(file.updated_at ?? file.created_at ?? Date.now()),
    };
  },
};
