import { expect, test } from "@playwright/test";

/** Credit's pass (airy blue, 2026-12-03): what to pay before the statement closes, as real choices from the check-up's totals. */

const cents = (s: string) => Math.round(Number(s.replace(/[^0-9.]/g, "")) * 100);

test("one card: the pass offers to 10% or in full, and each choice says what it leaves", async ({ page }) => {
  await page.route("**/api/overview", async (route) => {
    const response = await route.fetch();
    const d = await response.json();
    // pin the figures: maya's card balance moves with the calendar
    d.credit.total_balance_cents = 153_100; d.credit.total_limit_cents = 1_200_000; d.credit.utilization = 153_100 / 1_200_000;
    await route.fulfill({ response, json: d });
  });
  await page.goto("/?demo=maya&tab=plan/credit");
  const pass = page.getByTestId("credit-pass");
  const choices = pass.getByRole("radio");
  await expect(choices).toHaveCount(2);
  await expect(pass.getByRole("radio", { name: /To 10%/ })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("util-target-label")).toHaveText("Pay $331 to reach 10%");   // 1,531 − 10% of 12,000
  await expect(pass).toContainText("Leaves $1,200 on the cards · 10% used");
  await pass.getByRole("radio", { name: /In full/ }).click();
  await expect(pass.getByRole("heading")).toHaveText("Pay $1,531 to clear every card");
  await expect(pass).toContainText("Leaves $0 on the cards · 0% used");
  await expect(page.getByTestId("util-target-label")).toHaveCount(0);
  // the stub names where the money would come from, and what that account keeps
  await expect(page.getByTestId("credit-pass-from")).toContainText(/^From .+\$[\d,]+ left after$/);
  // the round button asks Ask about the chosen amount
  await pass.getByTestId("credit-pass-ask").click();
  await expect(page).toHaveURL(/tab=ask/);
});

test("over 30%: a third choice gets the total under 30%, and the amounts add up from the page's own figures", async ({ page }) => {
  await page.goto("/?demo=diego&tab=plan/credit");
  const pass = page.getByTestId("credit-pass");
  await expect(pass.getByRole("radio")).toHaveCount(3);
  const [fair, good, full] = await pass.getByRole("radio").locator("small").allInnerTexts();
  expect(cents(fair)).toBeLessThan(cents(good));
  expect(cents(good)).toBeLessThan(cents(full));
  await expect(page.getByTestId("credit-hero")).toContainText(`${full} of`);
});

test("in Chinese the pass reads in Chinese", async ({ page }) => {
  await page.goto("/?demo=diego&lang=zh&tab=plan/credit");
  const pass = page.getByTestId("credit-pass");
  await expect(pass).toContainText("账单日之前");
  await expect(pass.getByRole("radio", { name: /全部还清/ })).toBeVisible();
  await expect(page.getByTestId("util-target-label")).toContainText(/再还 \$\d.*10%/);
});
