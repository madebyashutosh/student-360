import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { env } from "@/lib/env";
import { prisma } from "@/lib/db/prisma";

function createAuth() {
  return betterAuth({
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    database: prismaAdapter(prisma, { provider: "postgresql" }),
    // Staff/students are provisioned by admins, so public sign-up is disabled.
    emailAndPassword: { enabled: true, disableSignUp: true },
    advanced: { useSecureCookies: env.NODE_ENV === "production" },
    plugins: [nextCookies()], // must be last
  });
}

type Auth = ReturnType<typeof createAuth>;
let instance: Auth | undefined;

/** Lazy so importing never requires env vars (build-time safe). */
export function getAuth(): Auth {
  return (instance ??= createAuth());
}
