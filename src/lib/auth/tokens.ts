import { randomBytes } from "node:crypto";
import { getAuth, INVITE_TOKEN_TTL_SECONDS, RESET_TOKEN_TTL_SECONDS } from "./auth";

/**
 * Account tokens reuse Better Auth's reset-password verification records, so the
 * `/reset-password` endpoint validates, expires and consumes them. Used for both
 * invitations (longer TTL) and admin-triggered resets.
 */
export async function issueAccountToken(userId: string, kind: "invite" | "reset"): Promise<string> {
  const ctx = await getAuth().$context;
  const token = randomBytes(24).toString("base64url");
  const ttl = kind === "invite" ? INVITE_TOKEN_TTL_SECONDS : RESET_TOKEN_TTL_SECONDS;
  await ctx.internalAdapter.createVerificationValue({
    value: userId,
    identifier: `reset-password:${token}`,
    expiresAt: new Date(Date.now() + ttl * 1000),
  });
  return token;
}

export async function isAccountTokenValid(token: string): Promise<boolean> {
  const ctx = await getAuth().$context;
  const record = await ctx.internalAdapter.findVerificationValue(`reset-password:${token}`);
  return !!record && record.expiresAt > new Date();
}

/** Hash of an unguessable random password: gives new accounts a credential nobody knows. */
export async function unusablePasswordHash(): Promise<string> {
  const ctx = await getAuth().$context;
  return ctx.password.hash(randomBytes(32).toString("base64url"));
}
