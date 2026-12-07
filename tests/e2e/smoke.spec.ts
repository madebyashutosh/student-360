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
