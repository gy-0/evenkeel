import { expect, test } from "@playwright/test";

test.afterEach(async ({ page }) => {
  // Drain in-flight route handlers before teardown: context.close() disposes route.fetch()
  // response bodies first, and a handler still reading response.json() would then crash with
  // "Response has been disposed". See close-revisit.spec.ts for the full anatomy of that race.
  await page.unrouteAll({ behavior: "wait" });
});

test("Plan → Credit shows the check-up from linked accounts", async ({ page }) => {
  await page.goto("/?demo=maya&tab=plan&view=credit");
  const c = page.getByTestId("credit-health");
  await expect(c).toBeVisible();
  await expect(page.getByTestId("credit-utilization")).toHaveText(/^\d+%$/);
  // The audit's band semantics: the aggregate tier is exposed on the arc, the legend has four escalating
  // tiers, and no tier marker is green — green belongs to money coming in.
  await expect(page.getByTestId("utilization-gauge")).toHaveAttribute("data-tier", /^(best|fine|high|severe)$/);
  const legend = page.getByTestId("utilization-legend");
  await expect(legend.locator("[data-tier]")).toHaveCount(4);
  await expect(legend.locator('[data-tier="best"]')).toContainText("0–10%");
  await expect(legend.locator('[data-tier="severe"]')).toContainText("50%+");
  // the best band's swatch is a neutral ink grey, not green
  const rgb = await legend.locator('[data-tier="best"] span[aria-hidden]').first().evaluate((el) => {
    const g = document.createElement("canvas").getContext("2d")!; g.fillStyle = getComputedStyle(el).backgroundColor; g.fillRect(0, 0, 1, 1);
    return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3);
  });
  expect(Math.max(...rgb) - Math.min(...rgb)).toBeLessThan(6);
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
  // Severity tiers on the per-card bars: 88% reads severe, 10% reads fine.
  await expect(page.getByTestId("per-card-utilization").locator('li[data-severity="severe"]')).toHaveCount(1);
  await expect(page.getByTestId("per-card-utilization").locator('li[data-severity="fine"]')).toHaveCount(1);
  await expect(page.getByTestId("utilization-gauge")).toHaveAttribute("data-tier", "severe");
});

test("the Chinese credit page is Chinese", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("plainsight.lang", "zh"));
  await page.goto("/?demo=maya&tab=plan&view=credit");
  await expect(page.getByText("信用卡额度用了").first()).toBeVisible();
  await expect(page.getByText("体检结果")).toBeVisible();
  await expect(page.getByTestId("credit-health")).not.toContainText("Your check-up");
});
test("a card in the 30–50% band reads as high, not severe, and the legend marks the current band", async ({ page }) => {
  await page.route("**/api/overview", async (route) => {
    const res = await route.fetch();
    const o = await res.json();
    o.credit = {
      cards: [
        { id: "v", name: "Scotia Visa", mask: "1111", balance_cents: 152000, limit_cents: 400000, utilization: 0.38, pay_to_fair_cents: 0, pay_to_good_cents: 120000, status: "fair" },
        { id: "m", name: "TD Mastercard", mask: "2222", balance_cents: 500, limit_cents: 100000, utilization: 0.005, pay_to_fair_cents: 0, pay_to_good_cents: 0, status: "good" },
      ],
      total_balance_cents: 152500, total_limit_cents: 500000, utilization: 0.305, interest_ytd_cents: 0, late_fees_12m: 0, nsf_fees_12m: 0,
      factors: [{ id: "utilization", status: "watch", title: "Using 31% of your card limits", title_zh: "信用卡额度用了 31%", detail: "Over 30% weighs on your score.", detail_zh: "超过 30% 会拉低信用分。" }],
      actions: [],
      note: "From your linked accounts only.", note_zh: "只根据你连接的账户计算。",
    };
    await route.fulfill({ response: res, json: o });
  });
  await page.goto("/?demo=maya&tab=plan&view=credit");
  await expect(page.getByTestId("credit-utilization")).toHaveText("31%");
  await expect(page.getByTestId("utilization-gauge")).toHaveAttribute("data-tier", "high");
  await expect(page.getByTestId("per-card-utilization").locator('li[data-severity="high"]')).toHaveCount(1);
  await expect(page.getByTestId("per-card-utilization").locator('li[data-severity="best"]')).toHaveCount(1);
  await expect(page.getByTestId("utilization-legend").locator('[data-tier="high"]')).toHaveAttribute("data-current", "true");
  await expect(page.getByTestId("utilization-legend").locator('[data-tier="severe"]')).not.toHaveAttribute("data-current", "true");
});
