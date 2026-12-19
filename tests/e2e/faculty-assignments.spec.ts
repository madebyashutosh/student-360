import "dotenv/config";
import { expect, test, type Page } from "@playwright/test";

// Needs the local dev data: an administrator (SEED_ADMIN_*), CSE with program BTECH-CSE / Section A, and an active CSE
// faculty user plus a CSE subject offered in semester 3 (the DSA subject and faculty1 from the dev seed).
async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Institutional email").fill(process.env.SEED_ADMIN_EMAIL ?? "");
  await page.getByLabel("Password", { exact: true }).fill(process.env.SEED_ADMIN_PASSWORD ?? "");
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}

async function pick(page: Page, trigger: string, option: string | RegExp) {
  await page.locator(trigger).click();
  await page.getByRole("option", { name: option }).first().click();
}

test("anonymous users cannot use the assignment API", async ({ request }) => {
  expect((await request.get("/api/v1/attendance/assignments")).status()).toBe(401);
  expect((await request.post("/api/v1/attendance/assignments", { data: {} })).status()).toBe(401);
});

test("an administrator assigns and removes faculty from Subject Management, not Attendance", async ({ page }) => {
  await signIn(page);

  await page.goto("/attendance/settings");
  await expect(page.getByRole("heading", { name: "Attendance thresholds" })).toBeVisible();
  await expect(page.getByText("Faculty assignments", { exact: true })).toHaveCount(0);

  // Existing assignments are real data: only use a combination that is free, and remove exactly what this test adds.
  await page.goto("/subjects?tab=assignments&academicYear=2026-27");
  const taken = page.getByRole("row").filter({ hasText: "CSE-203" }).filter({ hasText: "Aarav Sharma" });
  test.skip((await taken.count()) > 0, "Aarav Sharma is already assigned to CSE-203 for 2026-27 on this database");

  await page.goto("/subjects");
  await page.getByRole("link", { name: "Faculty Assignments" }).click();
  await expect(page).toHaveURL(/tab=assignments/);
  await expect(page.getByRole("heading", { name: "Assign faculty" })).toBeVisible();

  await pick(page, "#ctx-year", "2026-27");
  await pick(page, "#ctx-program", /BTECH|B\.Tech Computer Science/);
  await pick(page, "#ctx-section", /Section A/);
  await pick(page, "#ctx-semester", /Semester 3/);
  await pick(page, "#ctx-subject", /CSE-203/);
  await pick(page, "#as-faculty", "Aarav Sharma");
  await page.getByRole("button", { name: "Assign", exact: true }).click();
  await expect(page.getByText("Faculty assigned")).toBeVisible();

  const row = page.getByRole("row").filter({ hasText: "CSE-203" }).filter({ hasText: "2026-27" });
  await expect(row.getByText("Aarav Sharma")).toBeVisible();

  // The same choice is now a duplicate and is stopped before it is sent.
  await pick(page, "#as-faculty", "Aarav Sharma");
  await expect(page.getByText(/already assigned to that subject and section/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Assign", exact: true })).toBeDisabled();

  // Filters live in the URL and narrow the list.
  await page.goto("/subjects?tab=assignments&semester=5");
  await expect(page.getByText("No assignments match the filters")).toBeVisible();

  await page.goto("/subjects?tab=assignments&academicYear=2026-27");
  await page.getByRole("button", { name: /Remove Aarav Sharma from CSE-203/ }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText("Assignment removed")).toBeVisible();
  await expect(taken).toHaveCount(0);
});

test("the tab fits a phone screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await signIn(page);
  await page.goto("/subjects?tab=assignments");
  await expect(page.getByRole("heading", { name: "Assign faculty" })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});
