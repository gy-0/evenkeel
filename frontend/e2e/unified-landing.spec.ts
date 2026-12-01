import { expect, test } from "@playwright/test";

test("the example keeps each balance and transaction in the bank's currency", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("All your money, in one place.");
  const preview = page.getByTestId("bank-preview");
  await expect(preview.locator("figcaption")).toContainText("Example statement");
  await expect(preview.locator("dl dd")).toHaveText(["$4,286.50USD", "$8,104.20USD", "C$382.75CAD"]);
  await expect(preview.locator("dt").last()).toHaveText("TDCredit card · owed");
  const rows = preview.getByRole("listitem");
  await expect(rows).toHaveCount(4);
  await expect(rows.first()).toContainText("TD · CAD");
  await expect(rows.first()).toContainText("−C$64.25");
  await expect(rows.nth(1)).toContainText("+$1,850");
  const filter = preview.getByRole("combobox", { name: "Filter transactions by bank" });
  await filter.selectOption("TD");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Maple Market");
  await expect(preview.locator("dl dd")).toHaveCount(3);
  await filter.selectOption("");
  await expect(rows).toHaveCount(4);
});

test("the Chinese statement fits a phone and labels demo data in Chinese", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto("/zh");
  const preview = page.getByTestId("bank-preview");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("所有的钱，都在一处。");
  await expect(preview.locator("figcaption")).toContainText("示例对账单");
  await preview.getByRole("combobox", { name: "按银行筛选交易" }).selectOption("Ally");
  await expect(preview.getByRole("listitem")).toContainText("储蓄利息");
  expect(await preview.evaluate(el => Array.from(el.querySelectorAll("dt,dd,li,select")).every(child => child.getBoundingClientRect().right <= window.innerWidth))).toBe(true);
});

test("connecting a real bank starts signup, not an anonymous link", async ({ page }) => {
  await page.route("**/api/me", r => r.fulfill({ json: { user: null, accounts_enabled: true } }));
  await page.route("**/api/plaid/status", r => r.fulfill({ json: { enabled: true, env: "sandbox", sandbox_banks: [] } }));
  await page.goto("/");
  await page.getByRole("button", { name: "Connect your bank" }).click();
  await expect(page.getByPlaceholder("First name")).toBeVisible();
});
