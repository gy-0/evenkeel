import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import type { Overview } from "../src/api";

test.afterEach(async ({ page }) => {
  // Drain in-flight route handlers before teardown: context.close() disposes route.fetch()
  // response bodies first, and a handler still reading response.json() would then crash with
  // "Response has been disposed". See close-revisit.spec.ts for the full anatomy of that race.
  await page.unrouteAll({ behavior: "wait" });
});

// The two institutions deliberately use the same account and merchant names.
async function openLedger(page: Page, empty = false) {
  await page.route("**/api/overview", async route => {
    const response = await route.fetch();
    const d: Overview = await response.json();
    d.institutions = ["North Bank", "Harbor Bank"].map((name, n) => ({ id: String(n), name, accounts: 1, color: null }));
    d.accounts = d.institutions.map((i, n) => ({ ...d.accounts[0], id: "acct" + n, institution_id: i.id,
      name: "Everyday", mask: n ? "7788" : "2233", currency: n ? "CAD" : "USD" }));
    d.transactions = empty ? [] : [0, 1, 0].map((n, index) => ({ ...d.transactions[0], id: "entry" + index,
      account_id: d.accounts[n].id, account_name: "Everyday", display_name: index === 2 ? "Payroll" : "Corner Cafe",
      name: index === 2 ? "DIRECT DEP" : "CAFE REGISTER 16", merchant: null, date: d.as_of,
      amount_cents: index === 2 ? 35000 : n ? -899 : -425, currency: d.accounts[n].currency,
      category: index === 2 ? "INCOME" : "FOOD_AND_DRINK", category_name: index === 2 ? "Income" : "Food & drink",
      subcategory: null, pending: false }));
    await route.fulfill({ response, json: d });
  });
  await page.goto("/?demo=maya&tab=money/transactions");
}

const entries = (page: Page) => page.getByRole("button", { name: /^Open transaction details for/ });

test("institution, account, raw statement and kind compose across bank feeds", async ({ page }) => {
  await openLedger(page);
  await expect(entries(page)).toHaveCount(3);
  await expect(page.getByText("Totals are hidden for results in multiple currencies.")).toBeVisible();
  const search = page.getByRole("searchbox", { name: "Search transactions" });
  await search.fill("EVERYDAY north register");
  await expect(entries(page)).toHaveCount(1);
  await expect(entries(page)).toContainText("North Bank · Everyday · •• 2233");
  await search.fill("everyday");
  await page.getByRole("combobox", { name: "Institution" }).click();
  await page.getByRole("option", { name: "Harbor Bank" }).click();
  await page.getByRole("combobox", { name: "Account" }).click();
  await expect(page.getByRole("option", { name: /2233/ })).toHaveCount(0);
  await page.getByRole("option", { name: /7788/ }).click();
  await expect(entries(page)).toHaveCount(1);
  await expect(entries(page)).toContainText("−C$8.99");
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const csv = await readFile((await (await pending).path())!, "utf8");
  expect(csv).toContain('"Harbor Bank","Everyday",-8.99,"CAD",Posted');
  expect(csv).not.toContain("North Bank");
  await expect(page.getByTestId("txn-summary")).toContainText("−C$8.99");
  await page.getByRole("combobox", { name: "Category" }).click();
  await page.getByRole("option", { name: "Food & drink" }).click();
  await page.getByRole("combobox", { name: "Timeframe" }).click();
  await page.getByRole("option", { name: "Last month" }).click();
  await expect(entries(page)).toHaveCount(0);
  await page.getByRole("combobox", { name: "Timeframe" }).click();
  await page.getByRole("option", { name: "This month" }).click();
  await expect(entries(page)).toHaveCount(1);
  await page.getByRole("group", { name: "Quick transaction filters" }).getByRole("button", { name: "Income" }).click();
  await expect(page.getByText("No transactions match.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Export CSV" })).toHaveCount(0);
  await page.getByRole("button", { name: "Reset filters" }).click();
  await expect(search).toHaveValue("");
  await expect(entries(page)).toHaveCount(3);
});

test("compact phone filters show the matched count and preserve row provenance", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await openLedger(page);
  await page.getByRole("searchbox").fill("cafe");
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("combobox", { name: "Institution" }).click();
  await page.getByRole("option", { name: "North Bank" }).click();
  await sheet.getByRole("button", { name: "Show 1", exact: true }).click();
  await expect(entries(page)).toHaveCount(1);
  await expect(entries(page)).toContainText("North Bank · Everyday · •• 2233");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("an empty history does not present an ineffective filter reset", async ({ page }) => {
  await openLedger(page, true);
  await expect(page.getByText("No transactions yet.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Reset filters" })).toHaveCount(0);
  await expect(page.getByTestId("txn-summary")).toHaveCount(0);
});
