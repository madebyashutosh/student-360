import { expect, test, type Page } from "@playwright/test";

const html = (page: Page) => page.locator("html");

async function chooseTheme(page: Page, name: "Light" | "Dark" | "System") {
  await page.getByRole("radio", { name: `${name} theme` }).click();
}

test.describe("design system", () => {
  test.use({ colorScheme: "light" });

  test("theme selection persists and System follows the OS", async ({ page }) => {
    const errors: string[] = [];
    // next-themes 0.4.x injects a <script>; React 19 dev warns about it (upstream, dev-only, harmless).
    const knownDevWarning = /Encountered a script tag/;
    page.on("console", (m) => {
      if (m.type() === "error" && !knownDevWarning.test(m.text())) errors.push(m.text());
    });
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto("/design-system");
    await expect(html(page)).not.toHaveClass(/dark/);

    await chooseTheme(page, "Dark");
    await expect(html(page)).toHaveClass(/dark/);
    await page.reload();
    await expect(html(page)).toHaveClass(/dark/);

    await chooseTheme(page, "Light");
    await page.reload();
    await expect(html(page)).not.toHaveClass(/dark/);

    await chooseTheme(page, "System");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(html(page)).toHaveClass(/dark/);
    await page.emulateMedia({ colorScheme: "light" });
    await expect(html(page)).not.toHaveClass(/dark/);

    expect(errors).toEqual([]);
  });

  test("select, date picker and dialog work", async ({ page }) => {
    await page.goto("/design-system");

    await page.getByRole("combobox", { name: "Department" }).click();
    await page.getByRole("option", { name: "Mechanical" }).click();
    await expect(page.getByRole("combobox", { name: "Department" })).toHaveText("Mechanical");

    await page.getByRole("button", { name: "Admission date" }).click();
    await expect(page.getByRole("grid")).toBeVisible();
    await page.getByRole("gridcell").filter({ hasText: /^15$/ }).first().getByRole("button").click();
    await expect(page.getByRole("grid")).toBeHidden();

    await page.getByRole("button", { name: "Open dialog" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
  });
});
