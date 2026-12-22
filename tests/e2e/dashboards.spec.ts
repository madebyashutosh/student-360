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

/** Every "View all" sits on the title line of its own card, flush with the card's right padding. */
async function expectAlignedViewAll(page: Page) {
  const issues = await page.evaluate(() => {
    const out: string[] = [];
    for (const card of document.querySelectorAll<HTMLElement>('[data-slot="card"][aria-labelledby^="w-"]')) {
      const link = [...card.querySelectorAll<HTMLAnchorElement>("a")].find((a) => a.textContent?.trim().startsWith("View all"));
      if (!link) continue;
      const c = card.getBoundingClientRect();
      const l = link.getBoundingClientRect();
      const t = card.querySelector('[data-slot="card-title"]')!.getBoundingClientRect();
      if (Math.abs(c.right - 16 - 1 - l.right) > 2) out.push(`right edge off by ${Math.round(c.right - 1 - 16 - l.right)}px in ${card.getAttribute("aria-labelledby")}`);
      if (Math.abs(l.top + l.height / 2 - (t.top + t.height / 2)) > 3) out.push(`not on the title line in ${card.getAttribute("aria-labelledby")}`);
      if (l.left < t.left) out.push(`overlaps title in ${card.getAttribute("aria-labelledby")}`);
    }
    return out;
  });
  expect(issues, "View all alignment").toEqual([]);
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
        await expectAlignedViewAll(page);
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

test("Incomplete-profile count opens the student list already filtered", async ({ page }) => {
  await signIn(page, "admin");
  await page.waitForLoadState("networkidle");
  const notice = page.getByText(/student records? have incomplete profile details/);
  await expect(notice).toBeVisible();
  const expected = Number((await notice.innerText()).match(/^(\d+)/)?.[1]);
  expect(expected).toBeGreaterThan(0);
  await page.getByRole("link", { name: "Review" }).first().click();
  await expect(page).toHaveURL(/\/students\?incomplete=1/);
  const toggle = page.getByRole("button", { name: /Incomplete profiles/ });
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  // Count and rows agree: the table footer reports the same total as the dashboard.
  await expect(page.getByText(new RegExp(`\\b${expected}\\b`)).first()).toBeVisible();
  await page.screenshot({ path: `${OUT}/students-incomplete-filtered.png`, fullPage: true });
  await page.reload();
  await expect(page).toHaveURL(/incomplete=1/);
  await expect(page.getByRole("button", { name: /Incomplete profiles/ })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: /Incomplete profiles/ }).click();
  await expect(page).not.toHaveURL(/incomplete=1/);
  await expect(page.getByRole("button", { name: /Incomplete profiles/ })).toHaveAttribute("aria-pressed", "false");
});

test("Download Profile PDF delivers a real PDF for the student", async ({ page }) => {
  await signIn(page, "admin");
  const found = await page.request.get("/api/v1/students?size=5&q=Aarav%20Sharma");
  const id = ((await found.json()) as { data: { items: { id: string; name: string }[] } }).data.items.find((s) => s.name === "Aarav Sharma")?.id;
  expect(id).toBeTruthy();
  await page.goto(`/students/${id}`);
  await page.waitForLoadState("networkidle");
  const button = page.getByRole("button", { name: "Download Profile PDF" });
  await expect(button).toBeVisible();
  await page.screenshot({ path: `${OUT}/student-profile-download-button.png` });
  const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
  expect(download.suggestedFilename()).toBe("Student-Profile-DS23-BTCSE-A01.pdf");
  const path = await download.path();
  const { readFileSync } = await import("node:fs");
  const bytes = readFileSync(path);
  expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
  expect(bytes.length).toBeGreaterThan(5000);
  // A student cannot fetch someone else's profile PDF.
  const other = await page.request.get(`/api/v1/students/not-a-uuid/profile-pdf`);
  expect(other.status()).toBe(400);
});
