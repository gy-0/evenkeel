import { expect, test, type Page } from "@playwright/test";
import type { Overview } from "../src/api";

test.afterEach(async ({ page }) => {
  // Drain in-flight route handlers before teardown: context.close() disposes route.fetch()
  // response bodies first, and a handler still reading response.json() would then crash with
  // "Response has been disposed". See close-revisit.spec.ts for the full anatomy of that race.
  await page.unrouteAll({ behavior: "wait" });
});

async function accounts(page: Page, modify: (d: Overview) => void) {
  await page.route("**/api/overview", async route => {
    const response = await route.fetch();
    const d: Overview = await response.json();
    modify(d);
    await route.fulfill({ response, json: d });
  });
  await page.goto("/?demo=maya&tab=money/accounts");
}

test("a transactions-only CSV has no balance figures in either grouping or the sheet", async ({ page }) => {
  await accounts(page, d => {
    d.source = { kind: "csv", balance_known: false };
    d.accounts = [{ ...d.accounts[0], name: "Imported account", institution_id: "csv", balance_cents: 0, available_cents: 0 }];
    d.institutions = [{ id: "csv", name: "CSV", color: null, accounts: 1 }];
    d.transactions = [{ ...d.transactions[0], account_id: d.accounts[0].id, amount_cents: -325, currency: "USD" }];
  });
  const notice = "This CSV includes transactions but no balance.";
  await expect(page.getByText(notice)).toBeVisible();
  const row = page.getByRole("button", { name: /Imported account/ }).filter({has:page.locator("p")});
  await expect(row).not.toContainText("$");
  await page.getByText("By institution", { exact: true }).click();
  await expect(page.locator("#inst-csv")).not.toContainText("$");
  await row.click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText(notice)).toBeVisible();
  await expect(sheet).not.toContainText("$0");
  await expect(sheet.getByText("Available", { exact:true })).toHaveCount(0);
  await expect(sheet).toContainText("−$3.25");
});

test("bank sections preserve currencies, unassigned accounts and each bank's update state", async ({ page }) => {
  await accounts(page, d => {
    const bank = {color:null, accounts:1};
    d.currency = "USD";
    d.institutions = [{ ...bank, id:"foreign", name:"North Bank", synced_at:1700000000, stale:{code:"ITEM_ERROR"} },
      {...bank,id:"mixed",name:"Harbor Bank",accounts:2}, {...bank,id:"offline",name:"Offline Bank",accounts:0,error:{code:"item_error",message:"Unavailable"}}];
    const base = d.accounts[0];
    d.accounts = [ { ...base, id:"a", institution_id:"foreign", currency:"EUR", balance_cents:12345, group:"cash" },
      { ...base, id:"b", institution_id:"mixed", currency:"CAD", balance_cents:2500, group:"credit" },
      { ...base, id:"c", institution_id:"mixed", currency:"USD", balance_cents:1000, group:"cash" },
      { ...base, id:"u", institution_id:"not-listed", name:"Unassigned savings" } ];
  });
  await page.getByText("By institution", {exact:true}).click();
  const north = page.locator("#inst-foreign");
  await expect(north).toContainText("EUR 123.45");
  await expect(north).not.toContainText("$0");
  await expect(north).toContainText(/Last known balances.*Last updated:.*2023/);
  const mixed = page.locator("#inst-mixed");
  await expect(mixed.getByText("−C$25", {exact:true})).toHaveCount(2);
  await expect(mixed.getByText("$10", {exact:true})).toHaveCount(2);
  await expect(mixed).not.toContainText("Last updated");
  await expect(page.locator("#inst-offline")).toContainText("excluded from totals");
  await page.getByRole("button",{name:/Unassigned savings/}).click();
  await expect(page.getByRole("dialog").getByText("Unassigned savings")).toBeVisible();
});

test("an open sheet follows the selected account through a background refresh", async ({ page }) => {
  await page.clock.install();
  let refreshed = false;
  await accounts(page, d => {
    d.source.syncing = !refreshed;
    d.accounts[0].name = refreshed ? "Updated payroll account" : "Original payroll account";
  });
  await page.getByRole("listitem").getByRole("button", {name:/Original payroll account/}).filter({has:page.locator("p")}).click();
  await expect(page.getByRole("dialog")).toContainText("Original payroll account");
  refreshed = true;
  await page.clock.fastForward(8100);
  await expect(page.getByRole("dialog")).toContainText("Updated payroll account");
});
