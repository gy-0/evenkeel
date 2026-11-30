import { expect, test, type Page } from "@playwright/test";
import type { Overview } from "../src/api";

test.afterEach(async ({ page }) => {
  // Drain in-flight route handlers before teardown: context.close() disposes route.fetch()
  // response bodies first, and a handler still reading response.json() would then crash with
  // "Response has been disposed". See close-revisit.spec.ts for the full anatomy of that race.
  await page.unrouteAll({ behavior: "wait" });
});

async function openHome(page: Page, patch: (d: Overview) => void = () => {}) {
  await page.route("**/api/overview", async route => {
    const response = await route.fetch();
    const d = await response.json() as Overview;
    patch(d);
    await route.fulfill({ response, json: d });
  });
  await page.goto("/?demo=maya");
}

test("the net worth leads; the planning tools remain keyboard accessible", async ({ page }) => {
  await openHome(page, d => { d.net_worth.net_cents = 112355; d.net_worth.assets_cents = 312355; d.net_worth.liabilities_cents = 200000; });
  await expect(page.getByRole("heading", { level: 1, name: "Total net worth" })).toBeVisible();
  const position = page.getByTestId("home-position");
  for (const figure of ["$1,123.55", "$3,123.55", "$2,000", "USD"]) await expect(position).toContainText(figure);
  const plan = page.getByTestId("cash-planning");
  await expect(plan.locator(":scope > summary")).toContainText("Cash planning");
  await expect(page.getByTestId("safe-hero")).toBeHidden();
  await plan.locator(":scope > summary").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("safe-hero")).toBeVisible();
});

test("an institution opens its accounts and a recent transaction opens its own detail", async ({ page }) => {
  await openHome(page, d => { d.transactions.forEach((t,i) => { t.display_name = 'Ledger item '+i; }); });
  const bank = page.getByTestId("home-institutions").locator("li button").first();
  await bank.click();
  await expect(page.getByRole("heading", { name: "Accounts", exact: true }).first()).toBeVisible();
  await page.goto("/?demo=maya");
  const txn = page.getByTestId("home-recent").locator("li button").first();
  const name = (await txn.innerText()).match(/Ledger item \d+/)?.[0];
  expect(name).toBeTruthy();
  await txn.click();
  await expect(page.getByRole("dialog")).toContainText(name!);
});

test("a reused transaction id opens the selected account rather than the first match", async ({page}) => {
  await openHome(page, d=>{d.transactions = d.accounts.slice(0,2).map((a,n)=>({...d.transactions[0], id:'overlap', account_id:a.id, display_name:'Purchase '+n}));});
  await page.getByTestId('home-recent').getByRole('button',{name:/Purchase 1/}).click();
  await expect(page.getByRole('dialog')).toContainText('Purchase 1');
});

test("a balance-less CSV shows its activity, not a zero net worth or a planning forecast", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.addInitScript(() => localStorage.setItem("plainsight.lang", "zh"));
  await openHome(page, d => { d.source = {kind:"csv",balance_known:false}; });
  await expect(page.getByTestId("home-position")).toContainText("导入的 CSV 没有余额");
  await expect(page.getByTestId("position-amount")).toHaveCount(0);
  await expect(page.getByTestId("cash-planning")).toHaveCount(0);
  await expect(page.getByTestId("home-institutions")).not.toContainText("$0");
  await expect(page.getByTestId("home-recent").locator("li").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
});

test("potentially overlapping logins show both account feeds and warn before using totals", async ({page})=>{
  await openHome(page,d=>{ d.institutions.forEach(i=>{i.possible_overlap=true;}); });
  await expect(page.getByText(/balances and activity may be double-counted/)).toBeVisible();
  await page.getByRole('button',{name:'Check accounts'}).click();
  await expect(page.getByRole('heading',{name:'Accounts',exact:true}).first()).toBeVisible();
});

test("partial balances and provisional planning are qualified separately", async ({ page }) => {
  await openHome(page, d => { d.source.missing = ["Unavailable bank"]; d.other_currencies = ["CAD"]; d.cash.safe!.provisional = true; });
  await expect(page.getByTestId("home-position")).toContainText("Total excludes: Unavailable bank");
  await expect(page.getByTestId("home-position")).toContainText("USD only; other currencies excluded");
  await expect(page.getByTestId("cash-planning").locator(":scope > summary")).toContainText("Planning estimates");
});
