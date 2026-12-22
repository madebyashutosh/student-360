import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

// Browser QA for the role dashboards: real sign-in per role, then screenshots in light/dark and desktop/tablet/mobile.
// Needs the seeded demo data (`npm run db:seed:demo`) and a running app; skipped unless DEMO_E2E=true.
test.setTimeout(240_000);
test.skip(process.env.DEMO_E2E !== "true", "Set DEMO_E2E=true after `npm run db:seed:demo` to run the dashboard QA");

const DOMAIN = "demo.student360.example";
const PASSWORD = process.env.DEMO_SEED_PASSWORD ?? "Student360@Demo1";
const OUT = process.env.QA_DIR ?? "test-results/dashboards";

const ROLES: { who: string; role: string; path: RegExp }[] = [
  { who: "admin", role: "administrator", path: /\/admin\/dashboard/ },
  { who: "faculty1.cse", role: "teacher", path: /\/faculty\/dashboard/ },
  { who: "aarav.sharma", role: "student", path: /\/student\/dashboard/ },
  { who: "mentor1.cse", role: "mentor", path: /\/mentor\/dashboard/ },
  { who: "exam.cse", role: "examination", path: /\/examinations\/dashboard/ },
  { who: "events1", role: "events", path: /\/events\/dashboard/ },
  { who: "placement1", role: "placement", path: /\/placements\/dashboard/ },
  { who: "hod.cse", role: "hod", path: /\/institution\/dashboard/ },
];

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900, themes: ["light", "dark"] },
  { name: "tablet", width: 820, height: 1180, themes: ["light"] },
  { name: "mobile", width: 390, height: 844, themes: ["light", "dark"] },
] as const;

let lastSignIn = 0;
async function signIn(page: Page, who: string) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const wait = lastSignIn + 6000 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastSignIn = Date.now();
    await page.goto("/login");
    await page.getByLabel("Institutional email").fill(`${who}@${DOMAIN}`);
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: /sign in/i }).click();
    const left = await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 15_000, waitUntil: "commit" }).then(() => true, () => false);
    if (left) return;
    await new Promise((r) => setTimeout(r, 12_000));
  }
  throw new Error(`could not sign in as ${who}`);
}

mkdirSync(OUT, { recursive: true });

for (const { who, role, path } of ROLES) {
  test(`${role} dashboard renders and is screenshotted`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && !/favicon|Failed to load resource/.test(m.text()) && errors.push(m.text()));

    await signIn(page, who);
    await expect(page).toHaveURL(path);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/Good (morning|afternoon|evening),/);
    await expect(page.getByText("Action centre", { exact: true })).toBeVisible();

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const theme of vp.themes) {
        await page.evaluate((t) => localStorage.setItem("theme", t), theme);
        await page.reload({ waitUntil: "networkidle" });
        await expect(page.locator("html")).toHaveClass(theme === "dark" ? /dark/ : /^(?!.*dark).*$/);
        await page.screenshot({ path: `${OUT}/${role}-${vp.name}-${theme}.png`, fullPage: true });
      }
    }
    expect(errors, "browser console errors").toEqual([]);
  });
}

test("Switch demo user signs in as another account through the real flow", async ({ page }) => {
  await signIn(page, "admin");
  await expect(page).toHaveURL(/\/admin\/dashboard/);
  await page.waitForLoadState("networkidle");
  // The menu is a client component: retry until hydration has made the click effective.
  await expect(async () => {
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Account menu" }).click();
    await expect(page.getByRole("menuitem", { name: /Switch demo user/ })).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 15_000 });
  await page.getByRole("menuitem", { name: /Switch demo user/ }).click();
  await page.getByRole("menuitem", { name: /Teacher \/ Faculty/ }).click();
  await expect(page).toHaveURL(/\/faculty\/dashboard/, { timeout: 20_000 });
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Meenakshi Raman");
  // The previous account's pages are now refused: the session really changed.
  await page.goto("/admin/dashboard");
  await expect(page).toHaveURL(/access-denied/);
  await page.getByRole("button", { name: "Account menu" }).click();
  await expect(page.getByText("faculty1.cse@demo.student360.example")).toBeVisible();
});
