import { test, expect } from "@playwright/test";

test("pulse withholds the dashboard from visitors without operator access", async ({ page }) => {
  await page.goto("/pulse");
  await expect(page.getByText("Sign in with an operator account.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "The funnel, 30 days" })).toHaveCount(0);
  await expect(page.getByTestId("pulse-table")).toHaveCount(0);
});

test("pulse labels delivered ZIPs as events rather than purchases", async ({ page }) => {
  await page.route("**/api/me/funnel?**", route => route.fulfill({ json: { rows: [
    { day: "2026-11-29", event: "member_close_download", lang: "en", count: 2 },
  ] } }));
  await page.goto("/pulse");
  await expect(page.getByTestId("pulse-table")).toContainText("Member ZIP delivered to browser");
  await expect(page.getByText(/A checkout request is not a purchase/)).toBeVisible();
});
