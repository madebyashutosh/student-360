import { expect, test, type Page } from "@playwright/test";

// Requires the local demo accounts (`SEED_DEMO_USERS=true SEED_DEMO_PASSWORD=... npm run db:seed`).
const PASSWORD = process.env.E2E_DEMO_PASSWORD ?? process.env.SEED_DEMO_PASSWORD ?? "password123";

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Institutional email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}

const PAGES = [
  { path: "/academic-operations", title: /overview|lecture planning/i },
  { path: "/academic-operations/plans", title: /lecture plans/i },
  { path: "/academic-operations/calendar", title: /academic calendar/i },
  { path: "/academic-operations/timetable", title: /timetable/i },
  { path: "/academic-operations/progress", title: /progress/i },
  { path: "/academic-operations/teaching", title: /syllabus progress/i },
  { path: "/academic-operations/changes", title: /change history/i },
];

test.describe("academic coordinator", () => {
  test("every page renders with help and references and no console errors", async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
    page.on("console", (m) => m.type() === "error" && problems.push(`console: ${m.text()}`));
    page.on("response", (r) => r.status() >= 500 && problems.push(`${r.status()} ${r.url()}`));

    await signIn(page, "coordinator@example.edu");
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 800 }]) {
      await page.setViewportSize(viewport);
      for (const target of PAGES) {
        await page.goto(target.path);
        await expect(page.getByRole("heading", { level: 1 }).first()).toHaveText(target.title);
        await expect(page.locator('main a[href^="/help/guides/ao-"]').first()).toBeVisible();
        await expect(page.getByRole("region", { name: "References" }), target.path).toBeVisible();
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${target.path} overflows horizontally at ${viewport.width}px`).toBeLessThanOrEqual(1);
      }
    }
    expect(problems).toEqual([]);
  });

  test("has one entry point per task: retired pages are gone and the navigation lists only the final tabs", async ({ page }) => {
    await signIn(page, "coordinator@example.edu");
    for (const old of ["schedule", "extra-classes", "my-lectures", "alerts"]) {
      const res = await page.goto(`/academic-operations/${old}`);
      expect(res?.status(), old).toBe(404);
    }
    await page.goto("/academic-operations");
    const nav = page.getByRole("navigation", { name: "Lecture Planning sections" });
    await expect(nav.getByRole("link")).toHaveText(["Overview", "Section Plans", "Timetable", "Progress", "Syllabus Progress", "Change History"]);
  });

  test("the timetable opens the unified Add class dialog", async ({ page }) => {
    await signIn(page, "coordinator@example.edu");
    await page.goto("/academic-operations/timetable?view=month");
    await expect(page.getByRole("heading", { level: 1 }).first()).toHaveText(/timetable/i);
    await page.getByRole("button", { name: "Add class" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Add class" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("Required class", { exact: true })).toBeVisible();
    await expect(dialog.getByText("Extra class", { exact: true })).toBeVisible();
  });

  test("help links open an existing guide", async ({ page }) => {
    await signIn(page, "coordinator@example.edu");
    await page.goto("/academic-operations/progress");
    const href = await page.locator('main a[href^="/help/guides/ao-"]').first().getAttribute("href");
    expect(href).toMatch(/^\/help\/guides\/ao-/);
    const res = await page.goto(href ?? "/help");
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("API exposes the overview to the coordinator", async ({ page }) => {
    await signIn(page, "coordinator@example.edu");
    const res = await page.request.get("/api/v1/academic-operations/overview");
    expect(res.status()).toBe(200);
  });
});

test.describe("student", () => {
  test("can read but not change the schedule", async ({ page }) => {
    await signIn(page, process.env.E2E_STUDENT_EMAIL ?? "student@example.edu");
    await page.goto("/academic-operations/timetable");
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    // Staff reports are not for students: the pages send them to the timetable and the API refuses.
    for (const staffPage of ["progress", "teaching"]) {
      await page.goto(`/academic-operations/${staffPage}`);
      await expect(page).toHaveURL(/\/academic-operations\/timetable/);
    }
    expect((await page.request.get("/api/v1/academic-operations/overview")).status()).toBe(403);
    expect((await page.request.get("/api/v1/academic-operations/extra-class-report")).status()).toBe(403);

    const write = await page.request.post("/api/v1/academic-operations/rooms", { data: { code: "X1", name: "Room X", kind: "CLASSROOM" } });
    expect(write.status()).toBe(403);
    const history = await page.request.get("/api/v1/academic-operations/history");
    expect([200, 403]).toContain(history.status());
    if (history.status() === 200) expect((await history.json()).data.total).toBe(0);
    expect((await page.request.get("/api/v1/academic-operations/changes")).status()).toBe(404);
  });
});

test.describe("faculty", () => {
  test("cannot create plans or calendars", async ({ page }) => {
    await signIn(page, process.env.E2E_FACULTY_EMAIL ?? "faculty@example.edu");
    const plan = await page.request.post("/api/v1/academic-operations/plans", { data: {} });
    expect([400, 403]).toContain(plan.status());
    const room = await page.request.post("/api/v1/academic-operations/rooms", { data: { code: "X1", name: "Room X", kind: "CLASSROOM" } });
    expect(room.status()).toBe(403);
  });
});

test("anonymous users cannot reach the module", async ({ page, request }) => {
  await page.goto("/academic-operations");
  await expect(page).toHaveURL(/\/login/);
  expect((await request.get("/api/v1/academic-operations/overview")).status()).toBe(401);
});
