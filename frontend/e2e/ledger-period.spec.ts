import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function fixture(page: Page) {
  const d = await (await page.request.post("/api/overview", { data: { source: "demo", persona_id: "maya" } })).json();
  const member = { id: "fixture", name: "Fixture", plan: "free", banks: 2, limits: { days: 90, banks: 2, asks: 10 } };
  const banks = ["Alpha", "Beta"].map(name => ({ ...d.institutions[0], id: name, name }));
  const accounts = banks.map(b => ({ ...d.accounts[0], id: b.name, institution_id: b.id, name: b.name }));
  const row = (date: string, id: string, bank = "Alpha", category = "Shopping", reviewed = false) => ({ ...d.transactions[0], date, id, name: id, display_name: id, merchant: id, account_id: bank, account_name: bank, category_name: category, reviewed, review_key: id });
  const transactions = [row("2025-01-01", "Market new"), row("2024-02-29", "Market first"), row("2024-02-20", "Market second", "Beta"), row("2024-02-14", "Market filed", "Alpha", "Shopping", true), row("2024-02-10", "Market lunch", "Alpha", "Other"), row("2024-02-01", "Store"), row("2023-02-28", "Market old")];
  await page.route(u => u.pathname === "/api/me", r => r.fulfill({ json: { user: member, accounts_enabled: true } }));
  await page.route("**/api/me/overview", r => r.fulfill({ json: { ...d, member, source: { kind: "account" }, institutions: banks, accounts, transactions } }));
  await page.route("**/api/billing/status", r => r.fulfill({ json: { enabled: false } }));
  await page.route("**/api/me/month-close?*", r => {
    const month = new URL(r.request().url()).searchParams.get("month");
    return r.fulfill({ json: { source: "member", month, available_months: [month, "2024-02", "2022-01"], coverage: { stale_banks: [], missing_banks: [] }, currencies: [], rows: [] } });
  });
}

async function csv(page: Page) {
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /^(Export|导出) CSV$/ }).click();
  return (await readFile((await (await download).path())!, "utf8")).trim().split("\r\n").slice(1);
}

for (const lang of ["en", "zh"]) for (const width of [375, 1280]) test("period filters and downloaded CSV: " + lang + " at " + width, async ({ page }) => {
  const zh = lang === "zh", mobile = width === 375;
  await page.setViewportSize({ width, height: 820 });
  await fixture(page);
  await page.goto("/?tab=money/months&lang=" + lang + "#close");
  const studio = page.getByTestId("monthly-close");
  await studio.getByRole("combobox", { name: /Close month|对账月份/ }).selectOption("2024-02");
  await studio.getByRole("button", { name: /^(Export|导出归档)$/ }).click();
  const freeLink = studio.getByRole("link", { name: /free CSV|免费导出 CSV/ });
  await expect(freeLink).toHaveAttribute("href", "/?tab=money/transactions&month=2024-02"); // no member or source identity
  const originalDocument = await page.evaluate(() => performance.timeOrigin);
  await freeLink.click();
  await expect(page.getByRole("status").filter({ hasText: zh ? "2024年2月" : "Feb 2024" })).toBeVisible();
  const lines = await csv(page);
  expect(lines).toHaveLength(5);
  expect(lines.every(s => s.startsWith('"2024-02-'))).toBeTruthy();
  expect(lines.join("")).toContain("Market filed");
  expect(lines.join("")).toContain("Market second");
  await page.getByRole("searchbox").fill("Market");
  const filters = page.getByRole("button", { name: /^(Filters|筛选)$/ });
  const choose = async (label: string, option: string) => {
    await page.getByRole("combobox", { name: label, exact: true }).click();
    await page.getByRole("option", { name: option, exact: true }).click();
  };
  if (mobile) await filters.click();
  await choose(zh ? "金融机构" : "Institution", "Alpha");
  await choose(zh ? "类别" : "Category", zh ? "购物" : "Shopping");
  await page.getByRole("checkbox", { name: /Only unreviewed|只看未核对/ }).check();
  const done = page.getByRole("button", { name: /^(Show |查看 )/ });
  if (mobile) await done.click();
  let result = await csv(page);
  expect(result).toHaveLength(1); expect(result[0]).toContain("Market first");
  if (mobile) await filters.click();
  await choose(zh ? "时间范围" : "Timeframe", zh ? "2023年2月" : "Feb 2023");
  if (mobile) await done.click();
  result = await csv(page);
  expect(result).toHaveLength(1); expect(result[0]).toContain("Market old");
  await page.getByRole("searchbox").fill("unmatched");
  await expect(page.getByRole("button", { name: /^(Export|导出) CSV$/ })).toHaveCount(0);
  await page.getByRole("button", { name: /Reset filters|重置筛选/ }).click();
  expect(await csv(page)).toHaveLength(7);
  // The free alternative stays in the same document; returning resumes the original close, not today's month.
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(originalDocument);
  await page.getByRole("navigation", {name:zh ? "钱的分类" : "Money sections"}).getByRole("button", {name:zh ? (mobile ? "月报" : "按月回顾") : "Months", exact:true}).click();
  await expect(studio.getByRole("combobox", {name:/Close month|对账月份/})).toHaveValue("2024-02");
  await expect(studio.getByRole("button", {name:/^(Export|导出归档)$/})).toHaveAttribute("aria-current", "step");
  await expect(studio.getByText((zh ? "2024年2月" : "Feb 2024") + " · ZIP", {exact:true})).toBeVisible();
});

test("a close month outside the loaded history cannot export another month's rows", async ({ page }) => {
  await fixture(page);
  await page.goto("/?tab=money/months#close");
  const studio = page.getByTestId("monthly-close");
  await studio.getByRole("combobox", { name: "Close month" }).selectOption("2022-01");
  await studio.getByRole("button", { name: "Export", exact: true }).click();
  await studio.getByRole("link", { name: /free CSV/ }).click();
  await expect(page.getByText("No transactions match.")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Timeframe" })).toHaveText("Jan 2022");
  await expect(page.getByRole("button", { name: "Export CSV" })).toHaveCount(0);
});
