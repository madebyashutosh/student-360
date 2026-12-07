import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.fn();
vi.mock("resend", () => ({
  Resend: class {
    emails = { send };
  },
}));

const configured = !!process.env.DATABASE_URL;
const tag = `it-${randomUUID().slice(0, 8)}`;
const email = (name: string) => `${tag}.${name}@example.edu`;

describe.skipIf(!configured)("password reset email (mocked Resend)", () => {
  beforeAll(async () => {
    process.env.RESEND_API_KEY = "re_test";
    process.env.RESEND_FROM_EMAIL = "no-reply@school.edu";
    process.env.EMAIL_LOG_LINKS = "false";
    const { prisma } = await import("@/lib/db/prisma");
    for (const [name, status] of [["active", "ACTIVE"], ["suspended", "SUSPENDED"]] as const) {
      const user = await prisma.user.create({ data: { id: randomUUID(), name, email: email(name), emailVerified: true } });
      await prisma.userProfile.create({ data: { userId: user.id, status } });
    }
  });

  beforeEach(() => {
    send.mockReset();
    send.mockResolvedValue({ data: { id: "1" }, error: null });
  });

  afterAll(async () => {
    const { prisma } = await import("@/lib/db/prisma");
    await prisma.user.deleteMany({ where: { email: { startsWith: `${tag}.` } } });
  });

  it("emails a reset link to an active account, without logging it", async () => {
    const logs = [vi.spyOn(console, "info"), vi.spyOn(console, "error"), vi.spyOn(console, "warn")];
    const { getAuth } = await import("@/lib/auth/auth");
    await getAuth().api.requestPasswordReset({ body: { email: email("active"), redirectTo: "/reset-password" } });
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    const sent = send.mock.calls[0][0];
    expect(sent.to).toBe(email("active"));
    expect(sent.html).toContain("/reset-password?token=");
    expect(sent.text).toContain("1 hour");
    const token = /token=([^\s"&]+)/.exec(sent.text)?.[1] ?? "";
    expect(token.length).toBeGreaterThan(5);
    expect(logs.map((l) => l.mock.calls.flat().join(" ")).join(" ")).not.toContain(token);
  });

  it("sends nothing for suspended or unknown accounts", async () => {
    const { getAuth } = await import("@/lib/auth/auth");
    for (const address of [email("suspended"), email("ghost")]) {
      await getAuth().api.requestPasswordReset({ body: { email: address, redirectTo: "/reset-password" } });
    }
    await new Promise((r) => setTimeout(r, 200));
    expect(send).not.toHaveBeenCalled();
  });
});
