import { expect, test } from "@playwright/test";
import type { Overview } from "../src/api";

test.afterEach(async ({ page }) => {
  // Drain in-flight route handlers before teardown: context.close() disposes route.fetch()
  // response bodies first, and a handler still reading response.json() would then crash with
  // "Response has been disposed". See close-revisit.spec.ts for the full anatomy of that race.
  await page.unrouteAll({ behavior: "wait" });
});

test("statement entries compare exact cents only against covered dates and demo never saves them", async ({page}) => {
  const privateCalls: string[] = [];
  page.on("request", r => { if (r.url().includes("/api/me/statement-check")) privateCalls.push(r.method()); });
  await page.route("**/api/overview", async route => {
    const response = await route.fetch();
    const d: Overview = await response.json();
    const a = d.accounts.find(a => a.group === "cash")!;
    // Uniform endpoint value keeps this independent of which covered month the studio selects.
    d.accounts = [a];
    d.balances.days = d.review!.months.map(m=>m.month + "-02").sort();
    d.as_of = d.balances.days[d.balances.days.length-1];
    d.balances.series = {[a.id]: d.balances.days.map(() => 1234)};
    d.balances.review_from = {[a.id]:d.balances.days[0]};
    await route.fulfill({response,json:d});
  });
  await page.goto("/?demo=maya&tab=money/months&lang=en#close");
  const check = page.getByRole("region",{name:"Check a statement balance"});
  const amount = check.getByLabel(/^Closing balance/);
  await amount.fill("12.345");
  await expect(check.getByRole("button",{name:"Check sample balance"})).toBeDisabled();
  await amount.fill("12.34");
  await check.getByRole("button",{name:"Check sample balance"}).click();
  await expect(check).toContainText("Your entry matches the estimate.");
  await amount.fill("13.55");
  await check.getByRole("button",{name:"Update balance"}).click();
  await expect(check).toContainText(/Statement minus estimate: .*1[.]21/);
  await check.getByRole("button",{name:"Delete entry"}).click();
  await expect(check).not.toContainText("Statement minus estimate");
  const date = check.getByLabel("Statement closing date");
  await date.fill((await date.inputValue()).slice(0,8) + "01");
  await amount.fill("79.31");
  await check.getByRole("button",{name:"Check sample balance"}).click();
  await expect(check).toContainText("No comparison:");
  await expect(check).not.toContainText("Your entry matches");
  await page.reload();
  await expect(check.getByRole("button",{name:"Check sample balance"})).toBeVisible();
  await expect(check.getByRole("button",{name:"Delete entry"})).toHaveCount(0);
  expect(privateCalls).toEqual([]);
});

test("overlapping bank records never earn a matching verdict", async ({page}) => {
  await page.route("**/api/overview", async route => {
    const response = await route.fetch();
    const d: Overview = await response.json();
    const a = d.accounts.find(a => a.group === "cash")!;
    a.institution_id = d.institutions[0].id;
    d.institutions = d.institutions.map(b=>({...b, possible_overlap:true}));
    d.accounts = [a];
    d.balances.series = {[a.id]:d.balances.days.map(()=>0)};
    d.balances.review_from = {[a.id]:d.balances.days[0]};
    await route.fulfill({response,json:d});
  });
  await page.goto("/?demo=maya&tab=money/months&lang=en#close");
  const check = page.getByRole("region",{name:"Check a statement balance"});
  await check.getByLabel(/^Closing balance/).fill("0");
  await check.getByRole("button",{name:"Check sample balance"}).click();
  await expect(check).toContainText("two bank connections may include this same account");
  await expect(check).not.toContainText("matches the estimate");
});
