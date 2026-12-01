import { test, expect } from "@playwright/test";

// The Settings WeChat import: pick an .xlsx, show the parsed totals, neutral moves and categories.
// The API is mocked here so this test never reads a real bill; the parser has its own synthetic backend tests.
const RESULT = {
  format: "wechat_pay",
  currency: "CNY",
  period: { start: "2026-11-01", end: "2026-11-30" },
  summary: {
    rows: 4,
    income: { count: 1, cents: 100000 },
    expense: { count: 1, cents: 30000 },
    refund_in: { count: 1, cents: 5000 },
    refund_out: { count: 0, cents: 0 },
    neutral: {
      count: 1, cents: 20000,
      kinds: { transfer: { count: 1, cents: 20000 }, investment: { count: 0, cents: 0 }, card_payment: { count: 0, cents: 0 } },
      internal: { count: 0, cents: 0 }, own_account: { count: 1, cents: 20000 }, reversals: { count: 0, cents: 0 },
    },
    net_spending_cents: 25000,
    net_income_cents: 100000,
  },
  declared: {},
  checks: {
    count: { declared: 4, parsed: 4, matches: true },
    income: { declared_cents: 105000, computed_cents: 105000, matches: true, declared_count: 2, computed_count: 2, count_matches: true },
    expense: { declared_cents: 30000, computed_cents: 30000, matches: true, declared_count: 1, computed_count: 1, count_matches: true },
    neutral: { declared_cents: 0, computed_cents: 0, matches: true, declared_count: 0, computed_count: 0, count_matches: true },
  },
  raw_rows: 4,
  skipped: 0,
  duplicates: 0,
  existing_skipped: 0,
  notes: [],
  notes_zh: [],
  entries: [
    {
      id: "wx-1", at: "2026-11-02T10:00:00+08:00", date: "2026-11-02", amount_cents: 100000, signed_cents: 100000,
      currency: "CNY", direction: "in", flow: "income", neutral_kind: null, counterparty: "蓝海工作室", item: "项目款",
      method: "零钱", status: "已存入零钱", note: "", category: "INCOME", category_source: "income", book_direction: "in", own_account: false,
    },
    {
      id: "wx-2", at: "2026-11-03T12:00:00+08:00", date: "2026-11-03", amount_cents: 30000, signed_cents: -30000,
      currency: "CNY", direction: "out", flow: "expense", neutral_kind: null, counterparty: "星巴克", item: "咖啡",
      method: "零钱", status: "支付成功", note: "", category: "FOOD_AND_DRINK", category_source: "rule", book_direction: "out", own_account: false,
    },
    {
      id: "wx-3", at: "2026-11-04T12:00:00+08:00", date: "2026-11-04", amount_cents: 5000, signed_cents: 5000,
      currency: "CNY", direction: "in", flow: "refund", neutral_kind: null, counterparty: "星巴克", item: "咖啡退款",
      method: "零钱", status: "已退款", note: "", category: "OTHER", category_source: "refund", book_direction: "in", own_account: false,
    },
    {
      id: "wx-4", at: "2026-11-05T12:00:00+08:00", date: "2026-11-05", amount_cents: 20000, signed_cents: 0,
      currency: "CNY", direction: "internal", flow: "neutral", neutral_kind: "transfer", counterparty: "哆啦A豆", item: "转账",
      method: "零钱", status: "已转账", note: "", category: "TRANSFER_OUT", category_source: "own_account", book_direction: "in", own_account: true,
    },
  ],
};

test("settings imports a WeChat bill and shows its summary", async ({ page }) => {
  await page.route("**/api/import/wechat", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(RESULT) }));
  await page.goto("/?demo=maya&tab=settings");
  await expect(page.getByRole("heading", { name: "Imports" })).toBeVisible({ timeout: 10_000 });

  await page.getByTestId("wechat-import-input").setInputFiles({
    name: "wechat-bill.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: Buffer.from("synthetic xlsx bytes"),
  });

  const result = page.getByTestId("wechat-import-result");
  await expect(result).toBeVisible();
  await expect(result.getByText(/totals match the rows/i)).toBeVisible();
  await expect(result.getByText("¥1,000").first()).toBeVisible();
  await expect(result.getByText("¥300").first()).toBeVisible();
  await expect(result.getByText("¥50").first()).toBeVisible();
  await expect(result.getByText("¥200").first()).toBeVisible();
  await expect(result.getByText("Food & drink").first()).toBeVisible();
  await expect(result.getByText(/name “哆啦A豆”/)).toBeVisible();

  await result.getByText(/Transactions \(latest/).click();
  await expect(result.getByRole("cell", { name: "Own account" })).toBeVisible();
});
