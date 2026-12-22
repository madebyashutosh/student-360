import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/auth/auth", () => ({ getAuth: () => { throw new Error("must not authenticate"); } }));

async function load(nodeEnv: "development" | "production") {
  vi.resetModules();
  vi.doMock("@/lib/env", () => ({ env: { NODE_ENV: nodeEnv, DEMO_SEED_PASSWORD: undefined } }));
  return import("@/lib/auth/demo-switch");
}

describe("demo user switching", () => {
  it("is offered only outside production and only to demo accounts", async () => {
    const dev = await load("development");
    expect(dev.demoSwitchAvailable("admin@demo.student360.example")).toBe(true);
    expect(dev.demoSwitchAvailable("someone@university.edu")).toBe(false);
    expect(dev.demoSwitchAvailable(undefined)).toBe(false);
    const prod = await load("production");
    expect(prod.demoSwitchAvailable("admin@demo.student360.example")).toBe(false);
  });

  it("never authenticates in production", async () => {
    const prod = await load("production");
    await expect(prod.switchDemoUser(new Headers(), "admin@demo.student360.example", "hod.cse@demo.student360.example")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("refuses accounts outside the fixed demo list, even in development", async () => {
    const dev = await load("development");
    await expect(dev.switchDemoUser(new Headers(), "admin@demo.student360.example", "victim@university.edu")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(dev.switchDemoUser(new Headers(), "admin@demo.student360.example", "other.student@demo.student360.example")).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("refuses callers who are not already a demo account", async () => {
    const dev = await load("development");
    await expect(dev.switchDemoUser(new Headers(), "real.person@university.edu", "admin@demo.student360.example")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
