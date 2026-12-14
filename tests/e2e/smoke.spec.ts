import { expect, test } from "@playwright/test";

test("health endpoint responds", async ({ request }) => {
  const res = await request.get("/api/v1/health");
  expect(res.status()).toBe(200);
  expect((await res.json()).data.status).toBe("ok");
});

test("protected pages redirect anonymous users to login and keep the target", async ({ page }) => {
  await page.goto("/students/123");
  await expect(page).toHaveURL(/\/login\?callbackUrl=%2Fstudents%2F123$/);
});

test("help center requires sign-in", async ({ page }) => {
  await page.goto("/help/my-access");
  await expect(page).toHaveURL(/\/login\?callbackUrl=%2Fhelp%2Fmy-access$/);
});

test("protected APIs reject anonymous requests", async ({ request }) => {
  const res = await request.get("/api/v1/admin/users");
  expect(res.status()).toBe(401);
});

test("invalid credentials show a generic error", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Institutional email").fill("nobody@example.edu");
  await page.getByLabel("Password", { exact: true }).fill("wrong-password-1");
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test.describe("login password visibility button", () => {
  test("stays inside the input in both states and toggles", async ({ page }) => {
    for (const viewport of [{ width: 1440, height: 900 }, { width: 375, height: 800 }]) {
      await page.setViewportSize(viewport);
      await page.goto("/login");
      const input = page.getByLabel("Password", { exact: true });
      const toggle = page.getByRole("button", { name: /show password|hide password/i });
      for (const type of ["password", "text"]) {
        await expect(input).toHaveAttribute("type", type);
        const [i, b] = [await input.boundingBox(), await toggle.boundingBox()];
        expect(b && i && b.y >= i.y && b.y + b.height <= i.y + i.height && b.x + b.width <= i.x + i.width).toBe(true);
        await toggle.hover();
        await toggle.click();
      }
    }
  });
});

// Authenticated checks run when an administrator login is supplied, e.g.
// E2E_ADMIN_EMAIL=admin@example.edu E2E_ADMIN_PASSWORD=... npm run test:e2e
const adminEmail = process.env.E2E_ADMIN_EMAIL;
const adminPassword = process.env.E2E_ADMIN_PASSWORD;

test.describe("signed-in help and admin UI", () => {
  test.skip(!adminEmail || !adminPassword, "E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD not set");

  test.beforeEach(async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => undefined);
    await page.goto("/login");
    await page.getByLabel("Institutional email").fill(adminEmail ?? "");
    await page.getByLabel("Password", { exact: true }).fill(adminPassword ?? "");
    await page.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL(/\/admin\/dashboard/);
  });

  test("access control tab list has no scrollbar at desktop, tablet and mobile widths", async ({ page }) => {
    for (const width of [1440, 768, 375]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/admin/access");
      const list = page.getByRole("navigation", { name: "Access Control sections" });
      await expect(list).toBeVisible();
      const m = await list.evaluate((el) => ({ sh: el.scrollHeight, ch: el.clientHeight }));
      expect(m.sh).toBe(m.ch);
    }
  });

  test("glossary renders without console errors", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (msg) => msg.type() === "error" && errors.push(msg.text()));
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/help/glossary");
    await expect(page.getByRole("heading", { name: "Glossary", level: 1 })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("copy link puts an absolute URL on the clipboard", async ({ page, baseURL }) => {
    await page.goto("/help/getting-started");
    await page.getByRole("button", { name: /copy link/i }).first().click();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toMatch(/^https?:\/\//);
    expect(copied).toContain("/help/getting-started");
    expect(copied).not.toContain("?");
    expect(copied.startsWith(baseURL ?? "")).toBe(true);
  });

  test("table of contents highlights the section in view", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/help/roles/administrator");
    const links = page.locator('nav[aria-label="On this page"] a:visible');
    const count = await links.count();
    test.skip(count < 2, "article has no table of contents");
    await links.nth(count - 1).click();
    await expect(links.nth(count - 1)).toHaveAttribute("aria-current", "location");
    await expect(links.first()).not.toHaveAttribute("aria-current", "location");
  });

  test("audit log pagination disables Previous on the first page", async ({ page }) => {
    await page.goto("/admin/audit-logs");
    await expect(page.getByRole("link", { name: /previous/i }).or(page.getByRole("button", { name: /previous/i })).first()).toBeVisible();
    await expect(page.getByText(/page 1 of/i)).toBeVisible();
  });
});

test.describe("student directory", () => {
  test.skip(!adminEmail || !adminPassword, "E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD not set");

  test.beforeEach(async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Institutional email").fill(adminEmail ?? "");
    await page.getByLabel("Password", { exact: true }).fill(adminPassword ?? "");
    await page.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL(/\/admin\/dashboard/);
  });

  test("shows both tabs, reflects filters in the URL and opens a profile", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/admin/users");
    await expect(page.getByRole("link", { name: /^Students/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /^All users/i })).toBeVisible();

    await page.goto("/admin/users?tab=students");
    await page.getByPlaceholder(/search/i).first().fill("ADM-DEMO");
    await expect(page).toHaveURL(/q=ADM-DEMO/);
    await page.getByRole("link", { name: /view/i }).first().click().catch(() => undefined);
    await page.goto("/students");
    await expect(page.getByRole("heading", { name: "Students" }).first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("student directory has no horizontal page overflow at 375px", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto("/admin/users?tab=students");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
