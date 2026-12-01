import { expect, test } from "@playwright/test";

test.afterEach(async ({ page }) => {
  // Drain in-flight route handlers before teardown: context.close() disposes route.fetch()
  // response bodies first, and a handler still reading response.json() would then crash with
  // "Response has been disposed". See close-revisit.spec.ts for the full anatomy of that race.
  await page.unrouteAll({ behavior: "wait" });
});

// What a product needs before strangers are asked to link a bank: real legal pages, a contact, an honest 404,
// and upgrade buttons that never lead nowhere.

test("the privacy policy and the terms are public pages, in both languages, with a contact", async ({ page }) => {
  await page.goto("/privacy");
  await expect(page.getByRole("heading", { level: 1, name: "Privacy policy" })).toBeVisible();
  await expect(page.getByText("What we read from your bank")).toBeVisible();
  await expect(page.getByRole("link", { name: "support@gaoyuan.work" }).first()).toHaveAttribute("href", "mailto:support@gaoyuan.work");
  await expect(page).toHaveTitle(/Privacy policy/);
  await page.getByRole("link", { name: "Terms of use" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Terms of use" })).toBeVisible();
  await expect(page.getByText(/is not a bank, a broker, a lender, a financial adviser or a tax preparer/)).toBeVisible();
  await page.goto("/zh/privacy");
  await expect(page.getByRole("heading", { level: 1, name: "隐私政策" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
  await page.goto("/zh/terms");
  await expect(page.getByRole("heading", { level: 1, name: "使用条款" })).toBeVisible();
});

test("the legal pages name no competitor or AI vendor", async ({ page }) => {
  for (const path of ["/privacy", "/terms", "/zh/privacy", "/zh/terms"]) {
    await page.goto(path);
    await expect(page.locator("main")).not.toContainText(/Monarch|Copilot|YNAB|Rocket Money|ChatGPT|OpenAI|Grok|Perplexity|DeepSeek/i);
  }
});

test("an address that isn't a page says so instead of showing the landing page", async ({ page }) => {
  await page.goto("/this-page-does-not-exist");
  await expect(page.getByRole("heading", { level: 1, name: "There's no page here." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "All your money, in one place." })).toHaveCount(0);
  await page.getByRole("link", { name: "Back to the start" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "All your money, in one place." })).toBeVisible();
});

test("the landing page gives a way to reach a person, and quotes nobody anonymous", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#security").getByRole("link", { name: "support@gaoyuan.work" })).toHaveAttribute("href", "mailto:support@gaoyuan.work");
  await expect(page.locator("main blockquote")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText(/The founder of/);
});

test("nothing links to the checkout as a plain page: upgrades are asked for, and answered honestly", async ({ page }) => {
  for (const url of ["/", "/?demo=maya&tab=plan/whatif", "/?demo=maya&tab=settings", "/?demo=maya&tab=ask"]) {
    await page.goto(url);
    await page.waitForLoadState("networkidle");
    await expect(page.locator('a[href^="/api/billing"]')).toHaveCount(0);
  }
});

// "Today" is the visitor's day. One of these two zones is always on a different calendar date from UTC.
for (const zone of ["Pacific/Kiritimati", "Pacific/Pago_Pago"]) {
  test.describe(`in ${zone}`, () => {
    test.use({ timezoneId: zone });
    test("the data's today is the visitor's calendar date, and the page agrees with itself", async ({ page }) => {
      const overview = page.waitForResponse((r) => r.url().endsWith("/api/overview") && r.request().method() === "POST");
      await page.goto("/?demo=maya");
      const asOf = (await (await overview).json()).as_of as string;
      const local = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; });
      expect(asOf).toBe(local);
      await expect(page.getByTestId("home-position").locator("time")).toHaveAttribute("datetime", local);
      await page.getByTestId("cash-planning").locator(":scope > summary").click();
      const dayOfMonth = String(Number(local.slice(8)));
      const todayCell = page.getByTestId("ribbon-scroll").getByText("Today", { exact: true }).locator("..");
      await expect(todayCell).toContainText(dayOfMonth);
    });
  });
}

test("a real bank needs an account: connect asks for one first, and nothing is kept in the browser", async ({ page }) => {
  await page.route("**/api/plaid/status", (r) => r.fulfill({ json: { enabled: true, env: "sandbox", sandbox_banks: [] } }));
  let linkTokenCalls = 0;
  await page.route("**/api/plaid/link_token", (r) => { linkTokenCalls += 1; return r.fulfill({ status: 401, json: { error: { code: "account_required", message: "Create an account first.", details: [] } } }); });
  await page.goto("/");
  await page.getByRole("button", { name: "Connect your bank" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Create your account first. Your bank link is kept sealed with your account, never in this browser.");
  await expect(dialog.getByRole("button", { name: "Create account with a passkey" })).toBeVisible();
  expect(linkTokenCalls).toBe(0);                                             // Plaid is not opened for a visitor
  expect(await page.evaluate(() => localStorage.getItem("plainsight.connections.v1"))).toBeNull();
});

test("banks left in a browser from before accounts were needed are not opened: the page offers to keep or remove them", async ({ page }) => {
  let overviewWithConnections = 0;
  await page.route("**/api/overview", (r) => { if ((r.request().postData() || "").includes("connections")) overviewWithConnections += 1; return r.continue(); });
  await page.route("**/api/plaid/remove", (r) => r.fulfill({ json: { removed: true } }));
  await page.addInitScript(() => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("plainsight.connections.v1", JSON.stringify(["sealed-old-connection"])); sessionStorage.setItem("seeded", "1"); } });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "All your money, in one place." })).toBeVisible();
  await expect(page.getByText(/1 bank is linked in this browser from before accounts were needed/)).toBeVisible();
  expect(overviewWithConnections).toBe(0);                                    // the sealed connection is never sent to read data
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.getByText(/linked in this browser from before/)).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("plainsight.connections.v1"))).toBeNull();
});

test("unknown addresses answer 404, the real pages 200, and crawlers get real robots and sitemap files", async ({ request }) => {
  for (const path of ["/", "/zh", "/privacy", "/terms", "/zh/privacy", "/zh/terms"]) expect((await request.get(path)).status(), path).toBe(200);
  for (const path of ["/this-page-does-not-exist", "/docs", "/admin", "/zh/nope"]) expect((await request.get(path)).status(), path).toBe(404);
  const missing = await request.get("/api/nope");
  expect(missing.status()).toBe(404);
  expect((await missing.json()).error.code).toBe("not_found");
  // The interactive API docs are not part of a consumer product.
  expect((await request.get("/api/docs")).status()).toBe(404);
  expect((await request.get("/api/openapi.json")).status()).toBe(404);
  const robots = await request.get("/robots.txt");
  expect(robots.status()).toBe(200);
  expect(await robots.text()).toMatch(/^User-agent: \*$/m);
  expect(await robots.text()).toContain("Disallow: /api/");
  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.status()).toBe(200);
  expect(await sitemap.text()).toContain("<urlset");
  expect(await sitemap.text()).toContain("/privacy</loc>");
});

test("private answers are never cached", async ({ request }) => {
  const r = await request.post("/api/overview", { data: { source: "demo", persona_id: "maya" } });
  expect(r.headers()["cache-control"]).toBe("no-store");
});

test("the card payment that safe to spend sets aside is on the calendar too, as a card payment", async ({ page }) => {
  // Which day the payment falls on depends on today's date, so the event is pinned to a day that is always on screen.
  await page.route("**/api/overview", async (route) => {
    const res = await route.fetch();
    const o = await res.json();
    const day3 = o.forecast.days[3];
    day3.events = [{ label: "Blue Cash Preferred payment", cents: -89264, kind: "card_payment", logo: null }];
    await route.fulfill({ response: res, json: o });
  });
  await page.goto("/?demo=maya");
  await page.getByTestId("cash-planning").locator(":scope > summary").click();
  const pay = page.getByRole("button", { name: /^Blue Cash Preferred payment \$892\.64 on / });
  await expect(pay).toBeVisible();
  await pay.click();                                                           // the buoy opens its day first
  const detail = page.getByRole("region", { name: "The next two weeks" }).locator('[aria-live="polite"]');
  await expect(detail).toContainText("−$892.64");                              // the day shows the exact cents
  await detail.getByRole("button", { name: /Blue Cash Preferred payment/ }).click();  // it opens the card, not a bill
  await expect(page.getByTestId("credit-health")).toBeVisible();
});

test("a bank that has stopped updating is shown with how old its figures are, in either language", async ({ page }) => {
  const stale = async (route: import("@playwright/test").Route) => {
    const res = await route.fetch();
    const o = await res.json();
    o.institutions[0].stale = { code: "ITEM_LOGIN_REQUIRED" };
    o.institutions[0].synced_at = new Date(2026, 10, 12, 12).getTime() / 1000;   // Nov 12, noon
    await route.fulfill({ response: res, json: o });
  };
  await page.route("**/api/overview", stale);
  await page.goto("/?demo=maya");
  const note = page.getByText(/^\S.* hasn't updated since Nov 12: the bank needs you to sign in again\. Its balances and transactions are from then, so what's safe to spend may be off\./);
  await expect(note).toBeVisible();
  await expect(page.getByRole("button", { name: "Manage" })).toBeVisible();
  await page.addInitScript(() => localStorage.setItem("plainsight.lang", "zh"));
  await page.goto("/?demo=maya");
  await expect(page.getByText(/起就没有更新过：银行需要你重新登录。这家银行的余额和交易停在那一天/)).toBeVisible();
  await expect(page.locator("main")).not.toContainText("hasn't updated since");
});
