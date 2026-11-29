import { test, expect } from "@playwright/test";

/** The matcher's "start free" must not drop the visitor on a page where they hunt for the door again:
 *  ?signup opens the registration sheet directly. q.has, not q.get — a bare param is an empty string. */

test("the signup deep link opens the registration sheet", async ({ page }) => {
  await page.goto("http://localhost:8765/?signup");
  await expect(page.getByRole("dialog")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole("button", { name: /create account with a passkey/i })).toBeVisible();
});

test("the matcher's start free deep-links into signup", async ({ page }) => {
  await page.goto("http://localhost:8765/cards?c=us&g=500&d=200&o=1200");
  await expect(page.getByTestId("match-cta")).toBeVisible({ timeout: 15_000 });
  const href = await page.getByTestId("match-cta").locator("a").first().getAttribute("href");
  expect(href).toContain("signup");
});
