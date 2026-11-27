import { expect, test } from "@playwright/test";

test("Plan → Credit shows the check-up from linked accounts", async ({ page }) => {
  await page.goto("/?demo=maya&tab=plan&view=credit");
  const c = page.getByTestId("credit-health");
  await expect(c).toBeVisible();
  await expect(page.getByTestId("credit-utilization")).toHaveText(/^\d+%$/);
  await expect(c.getByText("Your check-up")).toBeVisible();
  await expect(c.getByText(/A score also depends on things banks don't share/)).toBeVisible();
  await c.getByRole("button", { name: "Ask about my credit" }).click();
  await expect(page).toHaveURL(/tab=ask/);
});

test("a card carrying a big balance gets a concrete pay-down, and tiny ones are not suggested", async ({ page }) => {
  await page.route("**/api/overview", async (route) => {
    const res = await route.fetch();
    const o = await res.json();
    o.credit = {
      cards: [
        { id: "v", name: "Scotia Visa", mask: "1111", balance_cents: 310000, limit_cents: 350000, utilization: 0.8857, pay_to_fair_cents: 205000, pay_to_good_cents: 275000, status: "high" },
        { id: "m", name: "TD Mastercard", mask: "2222", balance_cents: 10100, limit_cents: 100000, utilization: 0.101, pay_to_fair_cents: 0, pay_to_good_cents: 100, status: "fair" },
      ],
      total_balance_cents: 320100, total_limit_cents: 450000, utilization: 0.7113, interest_ytd_cents: 10392, late_fees_12m: 1, nsf_fees_12m: 0,
      factors: [{ id: "utilization", status: "act", title: "Using 71% of your card limits", title_zh: "信用卡额度用了 71%", detail: "Over 30% weighs on your score.", detail_zh: "超过 30% 会拉低信用分。" }],
      actions: [{ card: "Scotia Visa", cents: 205000, text: "Pay $2,050 on Scotia Visa before its statement closes to bring it under 30%.", text_zh: "在 Scotia Visa 出账单之前再还 $2,050，就能降到 30% 以下。" }],
      note: "From your linked accounts only.", note_zh: "只根据你连接的账户计算。",
    };
    await route.fulfill({ response: res, json: o });
  });
  await page.goto("/?demo=maya&tab=plan&view=credit");
  await expect(page.getByTestId("credit-utilization")).toHaveText("71%");
  await expect(page.getByText("Pay $2,050 on Scotia Visa before its statement closes to bring it under 30%.")).toBeVisible();
  await expect(page.getByText(/pay \$2,050 to get under 30%/i).first()).toBeVisible();
  await expect(page.getByText(/pay \$1 to get under 10%/i)).toHaveCount(0);
});

test("the Chinese credit page is Chinese", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("plainsight.lang", "zh"));
  await page.goto("/?demo=maya&tab=plan&view=credit");
  await expect(page.getByText("信用卡额度用了").first()).toBeVisible();
  await expect(page.getByText("体检结果")).toBeVisible();
  await expect(page.getByTestId("credit-health")).not.toContainText("Your check-up");
});
