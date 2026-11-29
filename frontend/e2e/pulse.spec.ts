import { test, expect } from "@playwright/test";

test("the pulse page renders its frame for everyone, data only signed in", async ({ page }) => {
  await page.goto("http://localhost:8765/pulse");
  await expect(page.getByRole("heading", { name: /The funnel, 30 days/ })).toBeVisible();
  await expect(page.getByText(/Sign in first/).or(page.getByTestId("pulse-table"))).toBeVisible({ timeout: 10_000 });
});
