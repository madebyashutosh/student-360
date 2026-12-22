import { z } from "zod";

const serverSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().url(),
  DIRECT_URL: z.string().url().optional(),
  BETTER_AUTH_SECRET: z.string().min(32, "Use `openssl rand -base64 32`"),
  BETTER_AUTH_URL: z.string().url(),
  NEXT_PUBLIC_APP_URL: z.string().url(),
  STORAGE_ENDPOINT: z.string().url(),
  STORAGE_REGION: z.string().min(1),
  STORAGE_ACCESS_KEY: z.string().min(1),
  STORAGE_SECRET_KEY: z.string().min(1),
  // Browser-reachable endpoint used only for signed URLs, when it differs from STORAGE_ENDPOINT.
  STORAGE_PUBLIC_ENDPOINT: z.string().url().optional(),
  // Transactional email (Resend). All optional: when unset, development logs a notice and production reports failure.
  RESEND_API_KEY: z.string().optional(),
  RESEND_FROM_EMAIL: z.string().email("RESEND_FROM_EMAIL must be a valid email address").optional().or(z.literal("")),
  RESEND_FROM_NAME: z.string().optional(),
  // Development only: print action links (which contain tokens) to the server log instead of emailing.
  EMAIL_LOG_LINKS: z.enum(["true", "false"]).optional(),
  // The shared password of the seeded demo accounts, used by the demo walkthrough (login quick-sign-in, "Switch demo user").
  DEMO_SEED_PASSWORD: z.string().min(8).optional(),
});

export type Env = z.infer<typeof serverSchema>;

let cached: Env | undefined;

function load(): Env {
  if (cached) return cached;
  const parsed = serverSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    throw new Error(`Invalid environment variables:\n${issues}`);
  }
  cached = parsed.data;
  return cached;
}

/**
 * Server-only validated environment. Validation is lazy (first property access)
 * so `next build` does not require secrets. Never import this in client components.
 */
export const env: Env = new Proxy({} as Env, {
  get: (_target, key: string) => load()[key as keyof Env],
});
