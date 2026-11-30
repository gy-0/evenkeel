import { test, expect, type Page } from "@playwright/test";
import type { Overview } from "../src/api";

test.afterEach(async ({ page }) => {
  // Drain in-flight route handlers before teardown: context.close() disposes route.fetch()
  // response bodies first, and a handler still reading response.json() would then crash with
  // "Response has been disposed". See close-revisit.spec.ts for the full anatomy of that race.
  await page.unrouteAll({ behavior: "wait" });
});

async function visit(page: Page, modify: (d: Overview) => void, lang = "en") {
  await page.route("**/api/overview", async route => {
    const response = await route.fetch();
    const d: Overview = await response.json();
    modify(d);
    await route.fulfill({response, json: d});
  });
  await page.goto("/?demo=maya&tab=money/accounts&lang=" + lang);
}

test("exact date changes separate currencies, reverse debt in net change and exclude stale accounts", async ({ page }) => {
  await visit(page, d => {
    const base = d.accounts[0];
    d.accounts = [
      {...base, id:"us", name:"Payroll", currency:"USD", group:"cash", institution_id:"bank"},
      {...base, id:"card", name:"Card", currency:"USD", group:"credit", institution_id:"bank"},
      {...base, id:"ca", name:"Canadian savings", currency:"CAD", group:"cash", institution_id:"bank"},
      {...base, id:"old", name:"Stale bank account", institution_id:"stale"},
    ];
    d.institutions = [{id:"bank", name:"Test bank", accounts:3, color:null}, {id:"stale", name:"Old bank", accounts:1, color:null, stale:{code:"offline"}}];
    d.balances = {days:["2026-11-01","2026-11-02","2026-11-03"], series:{us:[0,25,125],card:[200,150,100],ca:[300,300,501],old:[999,999,999]},
      review_from:{us:"2026-11-01",card:"2026-11-01",ca:"2026-11-02",old:"2026-11-01"}};
  });
  const review = page.getByRole("region",{name:"Balance changes"});
  await expect(review).toContainText("posted transactions, not bank statements");
  await expect(review.getByRole("heading",{name:/USD · Net change/})).toContainText("+$2.25");
  await expect(review).not.toContainText("Canadian savings");
  await review.getByLabel("Start date").fill("2026-11-02");
  await expect(review.getByRole("heading",{name:/USD · Net change/})).toContainText("+$1.50");
  await expect(review.getByRole("heading",{name:/CAD · Net change/})).toContainText("+C$2.01");
  await expect(review).not.toContainText("Stale bank account");
  await review.getByLabel("End date").fill("2026-11-01");
  await expect(review.getByRole("status")).toContainText("end date after the start");
  await expect(review.getByRole("heading",{name:/Net change/})).toHaveCount(0);
});

test("transactions without a balance show a localized explanation instead of zero", async ({page}) => {
  await page.setViewportSize({width:375,height:812});
  await visit(page, d => { d.source = {kind:"csv",balance_known:false}; }, "zh");
  const review = page.getByRole("region",{name:"余额变动"});
  await expect(review).toContainText("没有可用于倒推的余额");
  await expect(review.locator("input")).toHaveCount(0);
  await expect(review).not.toContainText("$");
});
