import { Resend } from "resend";
import { env } from "@/lib/env";

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export type EmailResult =
  | { status: "sent" }
  | { status: "skipped"; reason: "not-configured" }
  | { status: "failed"; reason: "not-configured" | "provider-error" | "invalid-config" };

function senderAddress(): string | null {
  const email = env.RESEND_FROM_EMAIL;
  if (!email) return null;
  const name = env.RESEND_FROM_NAME?.replace(/["<>\r\n]/g, "").trim();
  return name ? `${name} <${email}>` : email;
}

let client: Resend | undefined;
let clientKey: string | undefined;
function getClient(apiKey: string): Resend {
  if (!client || clientKey !== apiKey) {
    client = new Resend(apiKey);
    clientKey = apiKey;
  }
  return client;
}

/**
 * Email adapter (Resend). Never throws and never logs message bodies, links or tokens.
 * - Configured: delivers through Resend; provider errors are logged (name/status only) and reported as `failed`.
 * - Unconfigured, development/test: logs a non-sensitive notice and reports `skipped`.
 * - Unconfigured, production: logs an error and reports `failed`, so callers never assume delivery.
 */
export async function sendEmail(message: EmailMessage): Promise<EmailResult> {
  const apiKey = env.RESEND_API_KEY?.trim();
  const from = senderAddress();
  const production = env.NODE_ENV === "production";

  if (!apiKey || !from) {
    if (production) {
      console.error(
        `[email] Not delivered: set RESEND_API_KEY and RESEND_FROM_EMAIL (subject "${message.subject}").`,
      );
      return { status: "failed", reason: "not-configured" };
    }
    console.info(
      `[email:dev] Resend is not configured; "${message.subject}" was not sent. Set RESEND_API_KEY and RESEND_FROM_EMAIL to send real email.`,
    );
    return { status: "skipped", reason: "not-configured" };
  }

  try {
    const { error } = await getClient(apiKey).emails.send({
      from,
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
    });
    if (error) {
      console.error(`[email] Resend rejected "${message.subject}": ${error.name} (${error.statusCode ?? "no status"}).`);
      return { status: "failed", reason: "provider-error" };
    }
    return { status: "sent" };
  } catch {
    console.error(`[email] Resend request failed for "${message.subject}" (network or SDK error).`);
    return { status: "failed", reason: "provider-error" };
  }
}

/** Development convenience: print the action link locally. Never active in production. */
export function logDevLink(label: string, url: string): void {
  if (env.NODE_ENV === "production" || env.EMAIL_LOG_LINKS !== "true") return;
  console.info(`[email:dev-link] ${label}: ${url}`);
}

/** Runs delivery without holding up the response; `after()` keeps it alive on serverless where available. */
export function deliverInBackground(work: Promise<unknown>): void {
  const safe = work.catch(() => console.error("[email] Background delivery failed."));
  void import("next/server")
    .then(({ after }) => after(safe))
    .catch(() => undefined);
}

export function accountLink(path: string, token: string): string {
  const url = new URL(path, env.BETTER_AUTH_URL);
  url.searchParams.set("token", token);
  return url.toString();
}
