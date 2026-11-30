import { test, expect } from "@playwright/test";

const link = "/?demo=maya&tab=money/months#close";

function book(month: string) {
  return {
    source: "demo",
    month,
    available_months: [month],
    coverage: {
      first_date: "2025-09-01",
      last_date: month + "-28",
      truncated: false,
      syncing: false,
      possible_overlap_banks: [],
      stale_banks: [],
      missing_banks: [],
      excluded_count: 0,
    },
    assets: {
      rows: [
        {
          currency: "USD",
          accounts: 6,
          assets_open_cents: 14918646,
          assets_close_cents: 14979314,
          assets_net_cents: 60668,
          debt_open_cents: 1584678,
          debt_close_cents: 1537280,
          debt_net_cents: -47398,
          posted_net_cents: 28181,
          residual_cents: 79885,
          partial: true,
          items: [
            { name: "Total Checking ·· 0042", owes: false, open_cents: 9083531, close_cents: 9064314, entries_cents: -19217, unexplained_cents: 0, has_entries: true, net_cents: -19217 },
            { name: "High Yield Savings ·· 4412", owes: false, open_cents: 1840000, close_cents: 1840000, entries_cents: 0, unexplained_cents: 0, has_entries: false, net_cents: 0 },
            { name: "Blue Cash Preferred ·· 8821", owes: true, open_cents: 164678, close_cents: 117280, entries_cents: 47398, unexplained_cents: 0, has_entries: true, net_cents: -47398 },
            { name: "SEP IRA ·· 3307", owes: false, open_cents: 3085274, close_cents: 3215000, entries_cents: 0, unexplained_cents: 129726, has_entries: true, net_cents: 129726 },
            { name: "Individual Brokerage ·· 3310", owes: false, open_cents: 909841, close_cents: 860000, entries_cents: 0, unexplained_cents: -49841, has_entries: true, net_cents: -49841 },
            { name: "Direct Loan ·· 0915", owes: true, open_cents: 1420000, close_cents: 1420000, entries_cents: 0, unexplained_cents: 0, has_entries: false, net_cents: 0 },
          ],
        },
      ],
    },
    currencies: [
      {
        currency: "USD",
        posted_count: 2,
        pending_count: 0,
        posted_in_cents: 100,
        posted_out_cents: 50,
        income_cents: 100,
        spend_cents: 50,
        other_in_cents: 0,
        unclassified_out_cents: 0,
        transfer_in_cents: 0,
        transfer_out_cents: 0,
        card_payment_in_cents: 0,
        card_payment_out_cents: 0,
        pending_in_cents: 0,
        pending_out_cents: 0,
      },
    ],
    rows: [
      { date: "2025-11-02", institution: "B", account: "Checking", description: "Payroll", currency: "USD", amount_cents: 480000, bucket: "income", category: "INCOME", row_source: "demo_sample" },
      { date: "2025-11-05", institution: "B", account: "Checking", description: "Grocer", currency: "USD", amount_cents: -12000, bucket: "spend", category: "GENERAL_MERCHANDISE", row_source: "demo_sample" },
      { date: "2025-11-08", institution: "B", account: "Checking", description: "Rent", currency: "USD", amount_cents: -210000, bucket: "spend", category: "RENT_AND_UTILITIES", row_source: "demo_sample" },
    ],
  };
}

test.beforeEach(async ({ page }) => {
  await page.route("**/api/month-close**", async (route) => {
    const url = route.request().url();
    if (url.includes("/export")) return route.continue();
    const month = route.request().method() === "POST"
      ? route.request().postDataJSON().month
      : (/month=(\d{4}-\d{2})/.exec(url)?.[1] ?? "2025-11");
    await route.fulfill({ json: book(month) });
  });
});

test("asset movement shows reconstructed movement with honest framing", async ({ page }) => {
  await page.goto(link);
  const section = page.getByTestId("asset-movement");
  await expect(section).toBeVisible();
  await expect(section).toContainText("How your assets and debts moved");
  await expect(section).toContainText("estimates, never statement values");
  await expect(section).toContainText("Net change in assets");
  await expect(section).toContainText("Owed at month end");
  await expect(section).toContainText("Unexplained difference");
  await expect(section).toContainText("partial: some accounts have no transaction evidence");
  await expect(section).toContainText("$606.68");
  await expect(section).toContainText("$798.85");
  await expect(section).toContainText("Account by account");
  await expect(section).toContainText("Total Checking");
  await expect(section).toContainText("no ledger evidence");
  await expect(section.locator("dt", { hasText: "Explained by posted entries" })).toHaveCount(6);
  await expect(section.locator("dt", { hasText: "Unexplained difference" })).toHaveCount(7);
  const card = section.locator("li", { hasText: "Blue Cash Preferred" });
  await expect(card).toContainText("−$473.98");
  await expect(card).not.toContainText("+$473.98");
  await expect(section.locator("li", { hasText: "SEP IRA" })).toContainText("+$1,297.26");
  await expect(section.locator("li", { hasText: "Individual Brokerage" })).toContainText("−$498.41");
  await expect(section).toContainText("Posted entries include transfers and card settlements");
  await expect(page.getByTestId("flow-breakdown-USD")).toContainText("Where the money came from and went");
  await expect(page.getByTestId("flow-breakdown-USD")).toContainText("Income");
});

test("asset movement renders in Chinese", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("plainsight.lang", "zh"));
  await page.goto(link);
  const section = page.getByTestId("asset-movement");
  await expect(section).toContainText("资产与欠款的变动");
  await expect(section).toContainText("绝非对账单数字");
  await expect(section).toContainText("资产净变化");
  await expect(section).toContainText("未解释差额");
  await expect(section).toContainText("逐账户");
  await expect(section).toContainText("无流水佐证");
  await expect(section.locator("dt", { hasText: "由已入账流水解释" })).toHaveCount(6);
  await expect(section.locator("dt", { hasText: "未解释差额" })).toHaveCount(7);
});

test("missing assets never renders the section", async ({ page }) => {
  await page.unroute("**/api/month-close**");
  await page.route("**/api/month-close**", async (route) => {
    if (route.request().url().includes("/export")) return route.continue();
    const b = book("2025-11") as Record<string, unknown>;
    delete b.assets;
    await route.fulfill({ json: b });
  });
  await page.goto(link);
  await expect(page.getByTestId("asset-movement")).toHaveCount(0);
});
