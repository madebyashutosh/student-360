import { beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.fn();
vi.mock("resend", () => ({
  Resend: class {
    emails = { send };
  },
}));

const TOKEN = "tok_SECRET_123";
const message = { to: "a@example.edu", subject: "Subject", html: `<a href="https://x/${TOKEN}">x</a>`, text: `https://x/${TOKEN}` };

async function load(env: Record<string, string | undefined>) {
  vi.resetModules();
  for (const key of ["RESEND_API_KEY", "RESEND_FROM_EMAIL", "RESEND_FROM_NAME", "EMAIL_LOG_LINKS"]) delete process.env[key];
  Object.assign(process.env, {
    DATABASE_URL: "postgresql://u:p@localhost:5432/db",
    BETTER_AUTH_SECRET: "x".repeat(32),
    BETTER_AUTH_URL: "http://localhost:3000",
    NEXT_PUBLIC_APP_URL: "http://localhost:3000",
    STORAGE_ENDPOINT: "http://localhost:9000",
    STORAGE_REGION: "us-east-1",
    STORAGE_ACCESS_KEY: "k",
    STORAGE_SECRET_KEY: "s",
  });
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  return import("@/lib/email");
}

const logged = (spy: { mock: { calls: unknown[][] } }) => spy.mock.calls.flat().join(" ");

describe("sendEmail (mocked Resend)", () => {
  beforeEach(() => {
    send.mockReset();
    vi.restoreAllMocks();
  });

  it("sends html and text from the configured sender", async () => {
    send.mockResolvedValue({ data: { id: "1" }, error: null });
    const { sendEmail } = await load({ NODE_ENV: "production", RESEND_API_KEY: "re_k", RESEND_FROM_EMAIL: "no-reply@school.edu", RESEND_FROM_NAME: "Student 360" });
    await expect(sendEmail(message)).resolves.toEqual({ status: "sent" });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ from: "Student 360 <no-reply@school.edu>", to: message.to, html: message.html, text: message.text }),
    );
  });

  it("skips with a non-sensitive notice in development when unconfigured", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const { sendEmail } = await load({ NODE_ENV: "development" });
    await expect(sendEmail(message)).resolves.toEqual({ status: "skipped", reason: "not-configured" });
    expect(send).not.toHaveBeenCalled();
    expect(logged(info)).not.toContain(TOKEN);
  });

  it("fails loudly in production when unconfigured", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { sendEmail } = await load({ NODE_ENV: "production" });
    await expect(sendEmail(message)).resolves.toEqual({ status: "failed", reason: "not-configured" });
    expect(send).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalled();
  });

  it("reports provider errors without leaking the token or recipient body", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    send.mockResolvedValue({ data: null, error: { name: "validation_error", statusCode: 403, message: `domain not verified ${TOKEN}` } });
    const { sendEmail } = await load({ NODE_ENV: "production", RESEND_API_KEY: "re_k", RESEND_FROM_EMAIL: "no-reply@school.edu" });
    await expect(sendEmail(message)).resolves.toEqual({ status: "failed", reason: "provider-error" });
    expect(logged(error)).toContain("validation_error");
    expect(logged(error)).not.toContain(TOKEN);
  });

  it("survives a thrown network error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    send.mockRejectedValue(new Error(`boom ${TOKEN}`));
    const { sendEmail } = await load({ NODE_ENV: "production", RESEND_API_KEY: "re_k", RESEND_FROM_EMAIL: "no-reply@school.edu" });
    await expect(sendEmail(message)).resolves.toEqual({ status: "failed", reason: "provider-error" });
  });

  it("only prints links when explicitly enabled outside production", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    let mod = await load({ NODE_ENV: "development" });
    mod.logDevLink("Reset", "http://x/?token=abc");
    expect(info).not.toHaveBeenCalled();
    mod = await load({ NODE_ENV: "development", EMAIL_LOG_LINKS: "true" });
    mod.logDevLink("Reset", "http://x/?token=abc");
    expect(info).toHaveBeenCalledTimes(1);
    info.mockClear();
    mod = await load({ NODE_ENV: "production", EMAIL_LOG_LINKS: "true" });
    mod.logDevLink("Reset", "http://x/?token=abc");
    expect(info).not.toHaveBeenCalled();
  });
});

describe("email templates", () => {
  it("password reset has CTA, expiry, escaped content and a text alternative", async () => {
    const { passwordResetEmail, invitationEmail } = await import("@/lib/email/templates");
    const url = "http://localhost:3000/reset-password?token=abc&x=1";
    const reset = passwordResetEmail({ name: "<b>Ann</b>", url });
    expect(reset.html).toContain('href="http://localhost:3000/reset-password?token=abc&amp;x=1"');
    expect(reset.html).not.toContain("<b>Ann</b>");
    expect(reset.html).toContain("1 hour");
    expect(reset.text).toContain(`Choose a new password: ${url}`);
    const invite = invitationEmail({ name: "Ann", url });
    expect(invite.html).toContain("72 hours");
    expect(invite.text).toContain("Set your password");
  });
});
