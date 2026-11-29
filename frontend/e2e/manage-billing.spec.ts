import { expect, test, type Page } from "@playwright/test";

type Lifecycle = { plus?: boolean; customer?: boolean; open?: boolean; enabled?: boolean };
async function mockMember(page: Page, state: Lifecycle) {
  const base = await (await page.request.post("/api/overview", { data: { source: "demo", persona_id: "maya" } })).json();
  const user = () => ({ id: "fixture", name: "Test member", created_at: 1600000000, plan_until: null,
    plan: state.plus ? "plus" : "free", can_manage_billing: !!state.customer, billing_subscription_open: !!state.open,
    limits: state.plus ? null : { banks: 2, days: 90, asks: 10 }, asks_used: 0, banks: 1 });
  await page.route(u => u.pathname === "/api/me", r => r.fulfill({ json: { accounts_enabled: true, user: user() } }));
  await page.route("**/api/me/overview", r => r.fulfill({ json: { ...base, source: { kind: "account" }, member: user() } }));
  await page.route("**/api/billing/status", r => r.fulfill({ json: { enabled: state.enabled !== false, prices: { month: 799, year: 7999 } } }));
  const calls: string[] = [];
  for (const endpoint of ["portal", "checkout"]) {
    await page.route("**/api/billing/" + endpoint, r => { calls.push(endpoint); return r.fulfill({ json: { url: "/mock-" + endpoint } }); });
    await page.route("**/mock-" + endpoint, r => r.fulfill({ contentType: "text/html", body: "Test destination" }));
  }
  return calls;
}
const portal = (page: Page) => page.getByRole("button", { name: "Manage subscription" });
const buy = (page: Page) => page.getByRole("button", { name: /Get Plus|a month/ });

for (const plus of [false, true]) test("existing subscription with Plus access " + plus + " opens management only", async ({ page }) => {
  const calls = await mockMember(page, { customer: true, open: true, plus });
  await page.goto("/?tab=settings");
  await expect(portal(page)).toBeVisible(); await expect(buy(page)).toHaveCount(0);
  await portal(page).click(); await expect(page).toHaveURL(/mock-portal$/);
  expect(calls).toEqual(["portal"]);
});
for (const customer of [false, true]) test("free member with billing history " + customer + " can explicitly subscribe", async ({ page }) => {
  const calls = await mockMember(page, { customer });
  await page.goto("/?tab=settings");
  await expect(buy(page)).toHaveCount(2); await expect(portal(page)).toHaveCount(customer ? 1 : 0);
  await buy(page).first().click(); await expect(page).toHaveURL(/mock-checkout$/);
  expect(calls).toEqual(["checkout"]);
});
test("missing configuration offers support, not a second sale", async ({ page }) => {
  const calls = await mockMember(page, { customer: true, open: true, enabled: false });
  await page.goto("/?tab=settings");
  await expect(page.getByText(/Subscription management is unavailable/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Contact support" }).first()).toHaveAttribute("href", /^mailto:/);
  await expect(buy(page)).toHaveCount(0); expect(calls).toEqual([]);
});
test("portal failure keeps retry available without checkout", async ({ page }) => {
  const calls = await mockMember(page, { customer: true, open: true });
  await page.route("**/api/billing/portal", r => r.fulfill({ status: 502, json: { error: { code: "billing_error", message: "Portal unavailable", details: [] } } }), { times: 1 });
  await page.goto("/?tab=settings"); await portal(page).click();
  await expect(page.getByRole("alert").filter({ hasText: "Portal unavailable" })).toBeVisible();
  await expect(buy(page)).toHaveCount(0); await portal(page).click(); await expect(page).toHaveURL(/mock-portal$/);
  expect(calls).toEqual(["portal"]);
});
test("a held subscription at the close paywall leads to Settings, not checkout", async ({ page }) => {
  const calls = await mockMember(page, { customer: true, open: true });
  await page.route("**/api/me/month-close?*", r => {
    const month = new URL(r.request().url()).searchParams.get("month");
    return r.fulfill({ json: { source: "member", month, available_months: [month], coverage: { stale_banks: [], missing_banks: [] }, currencies: [], rows: [] } });
  });
  await page.goto("/?tab=money/months#close");
  const studio = page.getByTestId("monthly-close"); await studio.getByRole("button", { name: "Export", exact: true }).click();
  await studio.getByRole("link", { name: /existing subscription/ }).click(); await expect(portal(page)).toBeVisible();
  await expect(buy(page)).toHaveCount(0); expect(calls).toEqual([]);
});

test("complimentary access has neither a portal nor a purchase button", async ({ page }) => {
  const calls = await mockMember(page, { plus: true });
  await page.goto("/?tab=settings"); await expect(page.getByText("Active", { exact: true })).toBeVisible();
  await expect(buy(page)).toHaveCount(0); await expect(portal(page)).toHaveCount(0); expect(calls).toEqual([]);
});
for (const race of [false, true]) test("lifecycle change at checkout, server conflict " + race, async ({ page }) => {
  const state = { customer: true, open: false };
  const calls = await mockMember(page, state);
  await page.goto("/?tab=settings"); await expect(buy(page)).toHaveCount(2);
  if (race) await page.route("**/api/billing/checkout", r => {
    calls.push("conflict"); state.open = true;
    return r.fulfill({ status: 409, json: { error: { code: "subscription_open", message: "Manage existing subscription", details: [] } } });
  });
  else state.open = true;
  await buy(page).first().click(); await expect(buy(page)).toHaveCount(0);
  await expect(portal(page)).toBeVisible(); expect(calls).toEqual(race ? ["conflict"] : []);
});
