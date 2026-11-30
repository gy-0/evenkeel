import { expect, test } from "@playwright/test";
import type { Overview } from "../src/api";

test.afterEach(async ({ page }) => {
  // Drain in-flight route handlers before teardown: context.close() disposes route.fetch()
  // response bodies first, and a handler still reading response.json() would then crash with
  // "Response has been disposed". See close-revisit.spec.ts for the full anatomy of that race.
  await page.unrouteAll({ behavior: "wait" });
});

test.use({ viewport: {width:375,height:812}, hasTouch:true, reducedMotion:"reduce" });

test("手机：修改欠款、零与有符号差额；删除后返回输入框", async ({page}) => {
  await page.route("**/api/overview",async route => {
    const response = await route.fetch();
    const d: Overview = await response.json();
    const card = d.accounts.find(a=>a.group === "credit")!;
    d.accounts = [card];
    d.balances.series = {[card.id]:d.balances.days.map(()=>0)};
    d.balances.review_from = {[card.id]:d.balances.days[0]};
    await route.fulfill({response,json:d});
  });
  await page.goto("/?demo=maya&tab=money/months&lang=zh#close");
  const check = page.getByRole("region", {name:"核对账单余额"});
  const amount = check.getByLabel(/^期末欠款/);
  await amount.tap();
  await page.keyboard.type("25.40");
  await page.keyboard.press("Tab");
  await expect(check.getByRole("button",{name:"核对示例余额"})).toBeFocused();
  await page.keyboard.press("Enter");
  const row = check.getByRole("article");
  await expect(row).toContainText("账单高于估算");
  await expect(row.getByText("+$25.40",{exact:true})).toBeVisible();
  await row.getByRole("button",{name:"修改金额"}).tap();
  await expect(amount).toBeFocused();
  await page.keyboard.type("-0.21");
  await page.keyboard.press("Enter");
  await expect(row).toContainText("账单低于估算");
  await expect(row.locator("dd").last()).toHaveText("−$0.21");
  await row.getByRole("button",{name:"修改金额"}).tap();
  await expect(amount).toBeFocused();
  await page.keyboard.type("0");
  await page.keyboard.press("Enter");
  await expect(row.locator("dd").last()).toHaveText("$0");
  await expect(row).toContainText("你输入的余额与估算一致。");
  await row.getByRole("button",{name:"删除记录"}).tap();
  await expect(check.getByRole("status")).toHaveText("记录已删除。");
  await expect(amount).toBeFocused();
  await expect(amount).toHaveValue("");
  await expect(row).toHaveCount(0);
});

test("member feedback follows the server; failed writes preserve the draft and entry", async ({page}) => {
  const d: Overview = await (await page.request.post("/api/overview", {data:{source:"demo",persona_id:"maya"}})).json();
  const a = d.accounts.find(a=>a.group === "cash")!;
  const binding = {item_id:"fixture-item",institution_id:a.institution_id,account_id:a.id,currency:a.currency};
  const member = {id:"fixture",name:"Fixture",plan:"free",banks:1,limits:{days:90,banks:2,asks:10}};
  await page.route(u=>u.pathname === "/api/me",r=>r.fulfill({json:{user:member,accounts_enabled:true}}));
  await page.route("**/api/me/overview",r=>r.fulfill({json:{...d,member,source:{kind:"account"}}}));
  await page.route("**/api/me/month-close?*",r=>{
    const month = new URL(r.request().url()).searchParams.get("month");
    return r.fulfill({json:{source:"member",month,available_months:[month],coverage:{stale_banks:[],missing_banks:[]},currencies:[],rows:[]}});
  });
  let saves = 0, deletes = 0;
  await page.route("**/api/me/statement-check*",r=>{
    const method = r.request().method();
    if (method === "GET") return r.fulfill({json:{accounts:[binding],refs:[]}});
    if (method === "PUT") {
      const entry = r.request().postDataJSON();
      expect(entry.cents).toBe(-21);
      return ++saves === 1 ? r.abort() : r.fulfill({json:{accounts:[binding],refs:[entry]}});
    }
    expect(method).toBe("DELETE");
    return ++deletes === 1 ? r.abort() : r.fulfill({json:{ok:true}});
  });
  await page.goto("/?tab=money/months&lang=en#close");
  const check = page.getByRole("region",{name:"Check a statement balance"});
  const amount = check.getByLabel(/^Closing balance/);
  await amount.fill("-0.21");
  await amount.press("Enter");
  await expect(check.getByRole("alert")).toBeVisible();
  await expect(amount).toHaveValue("-0.21");
  await expect(check.getByRole("article")).toHaveCount(0);
  await amount.press("Enter");
  await expect(check.getByRole("status")).toHaveText("Statement balance saved.");
  const del = check.getByRole("button",{name:"Delete entry"});
  await del.tap();
  await expect(check.getByRole("alert")).toBeVisible();
  await expect(check.getByRole("article")).toBeVisible();
  await del.tap();
  await expect(check.getByRole("status")).toHaveText("Entry deleted.");
  await expect(check.getByRole("article")).toHaveCount(0);
});
