import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { env } from "@/lib/env";
import { prisma } from "@/lib/db/prisma";
import { accountLink, deliverInBackground, logDevLink, sendEmail } from "@/lib/email";
import { passwordResetEmail } from "@/lib/email/templates";
import { recordAudit } from "@/modules/audit/record";

export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;
export const RESET_TOKEN_TTL_SECONDS = 60 * 60;
export const INVITE_TOKEN_TTL_SECONDS = 60 * 60 * 72;

function createAuth() {
  return betterAuth({
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    database: prismaAdapter(prisma, { provider: "postgresql" }),
    session: { expiresIn: SESSION_MAX_AGE_SECONDS, updateAge: 60 * 60 * 24 },
    emailAndPassword: {
      enabled: true,
      // Staff/students are provisioned by admins, so public sign-up is disabled.
      disableSignUp: true,
      minPasswordLength: 8,
      resetPasswordTokenExpiresIn: RESET_TOKEN_TTL_SECONDS,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, token }) => {
        // Only live accounts receive a link; the endpoint's response never depends on this.
        const profile = await prisma.userProfile.findUnique({
          where: { userId: user.id },
          select: { status: true },
        });
        if (profile?.status !== "ACTIVE" && profile?.status !== "INVITED") return;
        const url = accountLink("/reset-password", token);
        logDevLink("Password reset", url);
        deliverInBackground(
          sendEmail({ to: user.email, ...passwordResetEmail({ name: user.name, url }) }),
        );
      },
      onPasswordReset: async ({ user }) => {
        const profile = await prisma.userProfile.findUnique({ where: { userId: user.id } });
        if (!profile) return;
        await prisma.$transaction(async (tx) => {
          await tx.userProfile.update({
            where: { userId: user.id },
            data: {
              activatedAt: profile.activatedAt ?? new Date(),
              // Accepting an invitation activates the account; other states are untouched.
              status: profile.status === "INVITED" ? "ACTIVE" : profile.status,
            },
          });
          await recordAudit(tx, {
            actor: { id: user.id, label: user.email },
            action: "USER_PASSWORD_SET",
            targetType: "USER",
            targetId: user.id,
            targetLabel: user.email,
            summary: `${user.email} set a new password`,
          });
        });
      },
    },
    databaseHooks: {
      session: {
        create: {
          // Enforces account status for every sign-in, not just in the UI.
          before: async (session) => {
            const profile = await prisma.userProfile.findUnique({
              where: { userId: session.userId },
              select: { status: true },
            });
            if (profile?.status !== "ACTIVE") {
              throw new APIError("FORBIDDEN", {
                message: "This account is not active. Please contact your administrator.",
              });
            }
          },
          after: async (session) => {
            const user = await prisma.user.findUnique({
              where: { id: session.userId },
              select: { email: true },
            });
            await prisma.$transaction(async (tx) => {
              await tx.userProfile.update({
                where: { userId: session.userId },
                data: { lastLoginAt: new Date() },
              });
              await recordAudit(tx, {
                actor: { id: session.userId, label: user?.email },
                action: "USER_LOGIN",
                targetType: "USER",
                targetId: session.userId,
                targetLabel: user?.email,
                summary: `${user?.email ?? "User"} signed in`,
              });
            });
          },
        },
      },
    },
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
