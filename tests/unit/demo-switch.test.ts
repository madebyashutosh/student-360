import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/auth/auth", () => ({ getAuth: () => { throw new Error("must not authenticate"); } }));

async function load(nodeEnv: "development" | "production") {
  vi.resetModules();
  vi.doMock("@/lib/env", () => ({ env: { NODE_ENV: nodeEnv, DEMO_SEED_PASSWORD: undefined } }));
  return import("@/lib/auth/demo-switch");
}

describe("demo walkthrough", () => {
  it("offers switching only to demo accounts, in every environment", async () => {
    for (const mode of ["development", "production"] as const) {
      const m = await load(mode);
      expect(m.demoSwitchAvailable("admin@demo.student360.example")).toBe(true);
      expect(m.demoSwitchAvailable("someone@university.edu")).toBe(false);
      expect(m.demoSwitchAvailable(undefined)).toBe(false);
    }
  });

  it("lists the personas and never includes a password", async () => {
    const m = await load("production");
    const options = m.demoLoginOptions();
    expect(options.personas.length).toBeGreaterThan(8);
    expect(JSON.stringify(options)).not.toMatch(/password|Student360@/i);
  });

  it("public sign-in refuses anything outside the fixed persona list", async () => {
    const m = await load("production");
    await expect(m.signInDemoUser("victim@university.edu")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(m.signInDemoUser("other.student@demo.student360.example")).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("switching refuses accounts outside the list and callers who are not demo accounts", async () => {
    const m = await load("production");
    await expect(m.switchDemoUser(new Headers(), "admin@demo.student360.example", "victim@university.edu")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(m.switchDemoUser(new Headers(), "real.person@university.edu", "admin@demo.student360.example")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
