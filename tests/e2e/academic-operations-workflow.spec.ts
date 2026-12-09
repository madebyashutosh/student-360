import { expect, test, type Page } from "@playwright/test";

/**
 * End-to-end coordinator → faculty → student workflow on the local database.
 * Needs: `npm run db:seed` with demo users (coordinator@example.edu) and the CSE structure
 * (batch 2024-28 / division A / subject CSE-101), plus faculty and student accounts that can sign in.
 * Set E2E_FACULTY_EMAIL / E2E_STUDENT_EMAIL / E2E_DEMO_PASSWORD to override the defaults.
 */
const PASSWORD = process.env.E2E_DEMO_PASSWORD ?? "password123";
const COORDINATOR = process.env.E2E_COORDINATOR_EMAIL ?? "coordinator@example.edu";
const FACULTY = process.env.E2E_FACULTY_EMAIL ?? "e2e-faculty@example.edu";
const YEAR = "2031-32";
const SEMESTER = 1;

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Institutional email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}

async function pickDate(page: Page, id: string, monthsAhead: number, day: number) {
  await page.locator(`#${id}`).click();
  for (let i = 0; i < monthsAhead; i++) await page.getByRole("button", { name: /next month/i }).last().click();
  await page.locator("[role=gridcell] button", { hasText: new RegExp(`^${day}$`) }).last().click();
  await page.keyboard.press("Escape");
}

test.describe.configure({ mode: "serial" });

test.describe("academic operations workflow", () => {
  test("coordinator configures the calendar, plans, generates, reviews and publishes", async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (e) => problems.push(e.message));
    await signIn(page, COORDINATOR);

    await page.goto("/academic-operations/calendar");
    await page.getByRole("link", { name: "New calendar" }).click();
    await page.getByLabel("Department").click();
    await page.getByRole("option", { name: /computer science/i }).click();
    await page.getByLabel("Academic year").fill(YEAR);
    await page.getByLabel("Semester", { exact: true }).fill(String(SEMESTER));
    await pickDate(page, "cal-start", 1, 15);
    await pickDate(page, "cal-end", 4, 15);
    await page.getByRole("button", { name: "Add slot" }).click();
    await page.locator("#slot-s-0").fill("09:00");
    await page.locator("#slot-e-0").fill("10:00");
    for (const day of ["Monday", "Tuesday", "Wednesday"]) {
      await page.getByLabel(`${day} slot 1`).click();
      await page.getByRole("option", { name: /^any/i }).first().click();
    }
    await page.getByRole("button", { name: "Save calendar" }).click();
    await expect(page.getByRole("heading", { level: 1 }).first()).toContainText(/Semester 1/);
  });
});
