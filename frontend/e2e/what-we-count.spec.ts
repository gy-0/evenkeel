import { test, expect } from "@playwright/test";

/** The privacy page says what is counted about visits and apply clicks, in the app's language, and the
 *  public policy describes the daily visitor code. Nothing is counted that these words don't name. */

test("the privacy page names what is counted, and Do Not Track", async ({ page }) => {
  await page.goto("/?demo=maya&tab=privacy");
  const s = page.getByTestId("what-we-count");
  await expect(s.getByRole("heading", { name: "What we count" })).toBeVisible({ timeout: 15000 });
  await expect(s.getByText("Visits are counted, not people")).toBeVisible();
  await expect(s.getByText("Apply clicks are recorded")).toBeVisible();
  await expect(s.getByText(/Do Not Track or Global Privacy Control on, visits aren't counted/)).toBeVisible();
});

test("the Chinese privacy page says the same", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("plainsight.lang", "zh"));
  await page.goto("/?demo=maya&tab=privacy");
  const s = page.getByTestId("what-we-count");
  await expect(s.getByRole("heading", { name: "我们统计什么" })).toBeVisible({ timeout: 15000 });
  await expect(s.getByText("访问只计数，不认人")).toBeVisible();
  await expect(s.getByText(/不跟踪/).first()).toBeVisible();
});

test("the public policy explains the daily visitor code in both languages", async ({ page }) => {
  await page.goto("/privacy");
  await expect(page.getByText(/random value that is replaced every day/)).toBeVisible({ timeout: 15000 });
  await page.goto("/zh/privacy");
  await expect(page.getByText(/每天更换的随机值/)).toBeVisible({ timeout: 15000 });
});
