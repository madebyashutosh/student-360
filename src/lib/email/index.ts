import { env } from "@/lib/env";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

/**
 * Email adapter. No paid provider is wired in: outside production the message is
 * written to the server log so invitation / reset links can be used locally.
 * In production nothing is delivered until a real transport is added here
 * (single place to change); the link is never logged in production.
 */
export async function sendEmail(message: EmailMessage): Promise<void> {
  if (env.NODE_ENV === "production") {
    console.warn(`[email] No email transport configured; message "${message.subject}" was not delivered.`);
    return;
  }
  console.info(`[email:dev] To: ${message.to}\n[email:dev] Subject: ${message.subject}\n${message.text}`);
}

export function accountLink(path: string, token: string): string {
  const url = new URL(path, env.BETTER_AUTH_URL);
  url.searchParams.set("token", token);
  return url.toString();
}
