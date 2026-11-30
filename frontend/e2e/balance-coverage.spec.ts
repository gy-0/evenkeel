import { expect, test, type Page } from "@playwright/test";
import type { Account, Overview } from "../src/api";

test.afterEach(async ({ page }) => {
  // Drain in-flight route handlers before teardown: context.close() disposes route.fetch()
  // response bodies first, and a handler still reading response.json() would then crash with
  // "Response has been disposed". See close-revisit.spec.ts for the full anatomy of that race.
  await page.unrouteAll({ behavior: "wait" });
});

async function bankFeed(page: Page, empty: boolean) {
  await page.route("**/api/overview", async route => {
    const response = await route.fetch();
    const d: Overview = await response.json();
    d.source = {kind:"account"};
    d.currency = "USD";
    const a = (id: string, name: string, currency: string | null, balance_cents: number | null, group: Account["group"] = "cash"): Account => ({...d.accounts[0], id, name, currency, balance_cents, group, institution_id:"harbor", comparison_unavailable:balance_cents === null || !currency});
    d.accounts = [a("missing","Everyday checking",empty ? null : "USD",null), a("unknown","Travel card",null,null,"credit"), ...(empty ? [] : [a("zero","Reserve checking","USD",0),a("cad","Canadian chequing","CAD",-1050),a("refund","Rewards card","CAD",-250,"credit")])];
    d.institutions = [{id:"harbor",name:"Harbor Credit Union",color:null,accounts:d.accounts.length}];
    d.other_currencies = empty ? [] : ["CAD"];
    d.balance_coverage = {status:empty ? "unavailable" : "partial",counted:empty ? 0 : 1,total:empty ? 2 : 3};
    d.net_worth = {...d.net_worth, net_cents:empty ? null : 0, assets_cents:empty ? null : 0, liabilities_cents:null};
    d.cash = {...d.cash, safe:null, balance_status:empty ? "unavailable" : "partial", available_cents:empty ? null : 0, balance_cents:empty ? null : 0};
    d.transactions = [{...d.transactions[0],account_id:"missing",account_name:"Everyday checking",display_name:"Station bakery",currency:empty ? null : "CAD",amount_cents:-325}];
    await route.fulfill({response,json:d});
  });
}

test("partial positions count true zero and keep signed subtotals separate by currency", async ({page}) => {
  await bankFeed(page,false);
  await page.goto("/?demo=maya");
  const position = page.getByTestId("home-position");
  await expect(position).toContainText("Partial net worth");
  await expect(position).toContainText("Includes 1 of 3 accounts");
  await expect(page.getByTestId("position-amount")).toHaveText("$0");
  await expect(position.locator("dl > div").filter({hasText:"Liabilities"})).not.toContainText("$0");
  const bank = page.getByTestId("home-institutions").getByRole("button",{name:/Harbor Credit Union/});
  await expect(bank).toContainText("−C$8");
  await expect(bank).toContainText("Includes 3 of 5 accounts");
  await expect(page.getByTestId("cash-planning")).toHaveCount(0);
  await bank.click();
  const section = page.locator("#inst-harbor");
  await expect(section.getByRole("button",{name:/Reserve checking/})).toContainText("$0");
  await expect(section.getByRole("button",{name:/Travel card/})).toContainText("Currency unknown");
  const row = section.getByRole("button",{name:/Everyday checking/});
  await expect(row).toContainText("Balance unavailable");
  await expect(row).not.toContainText("$");
  await row.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Station bakery");
  await expect(dialog).toContainText("−C$3.25");
  await expect(dialog).not.toContainText("$0");
});

test("no reported currencies: no dollar position or forecast; ledger stays readable in Chinese", async ({page})=>{
  await page.addInitScript(()=>localStorage.setItem("plainsight.lang","zh"));
  await page.setViewportSize({width:375,height:812});
  await bankFeed(page,true);
  await page.goto("/?demo=maya");
  await expect(page.getByTestId("home-position")).toContainText("暂无余额");
  for (const id of ["home-position","home-institutions","home-recent"]) await expect(page.getByTestId(id)).not.toContainText(/USD|\$/);
  await expect(page.getByTestId("cash-planning")).toHaveCount(0);
  const purchase = page.getByTestId("home-recent").getByRole("button",{name:/Station bakery/});
  await expect(purchase).toContainText("−3.25（币种未知）");
  await purchase.click();
  await expect(page.getByRole("dialog")).toContainText("−3.25（币种未知）");
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
});

test("first-link reveal can open without a usable balance or a cash plan", async ({page})=>{
  await bankFeed(page,true);
  await page.goto("/");
  await page.getByText(/Maya/).first().click();
  const reveal = page.getByTestId("reveal-position");
  await expect(reveal).toContainText("No balances available for this total.");
  await expect(reveal).not.toContainText(/USD|\$/);
  await expect(page.getByRole("dialog").getByRole("button",{name:"Cash planning"})).toHaveCount(0);
  await page.getByRole("button",{name:"See today"}).click();
  await expect(page.getByTestId("home-recent")).toContainText("Station bakery");
});

test("an old plotted zero is not a statement estimate when the current balance is missing", async ({page}) => {
  await page.route("**/api/overview", async route => {
    const response = await route.fetch();
    const d: Overview = await response.json();
    const a = d.accounts.find(a=>a.group === "cash")!;
    d.accounts = [{ ...a, currency:"CAD", balance_cents:null, comparison_unavailable:true }];
    d.balances.series = { [a.id]:d.balances.days.map(()=>0) };
    d.balances.review_from = { [a.id]:d.balances.days[0] };
    await route.fulfill({response,json:d});
  });
  await page.goto("/?demo=maya&tab=money/months&lang=en#close");
  const check = page.getByRole("region",{name:"Check a statement balance"});
  await check.getByLabel(/^Closing balance/).fill("0");
  await check.getByRole("button",{name:"Check sample balance"}).click();
  await expect(check).toContainText("the bank has not reported a usable balance");
  await expect(check).not.toContainText("matches the estimate");
});
