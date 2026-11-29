import { expect, test } from "@playwright/test";
import type { Overview } from "../src/api";

for (const [lang, width, state] of [["en",1280,"syncing"], ["zh",375,"syncing"], ["en",375,"empty"], ["zh",1280,"stale"]] as const) {
  test(`first bank: ${lang} / ${width} / ${state}`, async ({ page, request }, info) => {
    const zh = lang === "zh";
    await page.setViewportSize({width, height: width === 375 ? 812 : 900});
    const o: Overview = await (await request.post("/api/overview", {data:{source:"demo",persona_id:"maya"}})).json();
    o.source = {kind:"account",syncing:state === "syncing"};
    o.institutions = [{...o.institutions[0], name:"Harbor Bank", ...(state === "stale" ? {stale:{code:"item_error"}} : {})}];
    o.transactions = state === "empty" ? [] : [{...o.transactions[0],display_name:"Harbor bakery"}];
    o.counts.transactions = o.transactions.length;
    if (state !== "empty") {
      o.accounts = o.accounts.map(a=>({...a,balance_cents:null,comparison_unavailable:true}));
      o.balance_coverage = {total:o.accounts.length,counted:0,status:"unavailable"};
      o.net_worth.net_cents = null;
    }
    await page.route("**/api/me", r => r.fulfill({json:{user:{id:"new-member",name:"Ana",plan:"free"},accounts_enabled:true}}));
    await page.route("**/api/me/overview", r => r.fulfill({json:{institutions:[]}}));
    await page.route("**/api/plaid/status", r => r.fulfill({json:{enabled:true,env:"sandbox",sandbox_banks:[]}}));
    await page.route("**/api/plaid/link_token", r => r.fulfill({json:{link_token:"test-link"}}));
    await page.route("https://cdn.plaid.com/**", r => r.fulfill({contentType:"application/javascript",body:"window.Plaid={create(o){return {destroy(){},open(){o.onSuccess('test',{institution:{name:'Harbor Bank'}})}}}}"}));
    let release!: () => void;
    const hold = new Promise<void>(r=>{ release=r; });
    // The real connect response includes the member block; the app discards anything that does not belong to the signed-in owner.
    await page.route("**/api/me/connect", async r=>{await hold; await r.fulfill({json:{...o, member:{id:"new-member", name:"Ana", plan:"free"}}});});
    await page.goto("/?lang=" + lang);
    await page.getByRole("button",{name:zh ? "连接我的银行" : "Link my first bank"}).click();
    try {
      await expect(page.getByTestId("connect-progress")).toContainText("Harbor Bank");
      await page.screenshot({path:info.outputPath("waiting.png")});
    } finally { release(); }
    const dialog = page.getByRole("dialog");
    const ledger = dialog.getByRole("button",{name:zh ? "查看已有流水" : "View available transactions"});
    await expect(dialog.getByRole("status")).toContainText(state === "stale" ? "部分银行数据未能更新" : state === "empty" ? "No transactions received" : zh ? "交易记录仍在同步" : "Transaction history is still syncing");
    await expect(dialog.getByTestId("reveal-position")).toContainText(state === "empty" ? "$" : zh ? "没有可计入的余额" : "No balances available");
    expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({path:info.outputPath("reveal.png"), animations:"disabled"});
    if (state === "empty") await expect(ledger).toHaveCount(0);
    else {
      await expect(dialog.getByTestId("reveal-position")).not.toContainText(/\$0|—/);
      await ledger.click();
      await expect(page).toHaveURL(/view=transactions/);
      await expect(page.getByText("Harbor bakery",{exact:true}).first()).toBeVisible();
    }
  });
}
