import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

test.afterEach(async ({ page }) => {
  // Drain in-flight route handlers before teardown: context.close() disposes route.fetch()
  // response bodies first, and a handler still reading response.json() would then crash with
  // "Response has been disposed". See close-revisit.spec.ts for the full anatomy of that race.
  await page.unrouteAll({ behavior: "wait" });
});

// The information architecture: four places (Today, Money, Plan, Ask), Settings and Privacy under "me",
// old links redirected, and a Today that answers one question on a phone screen and a half.

const IPHONE = { viewport: { width: 390, height: 664 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const sections = (page: Page) => page.getByRole("navigation", { name: "Sections" });
const zh = (page: Page) => page.addInitScript(() => localStorage.setItem("plainsight.lang", "zh"));
const money = (cents: number) => (cents < 0 ? "−" : "") + "$" + Math.round(Math.abs(cents) / 100).toLocaleString("en-US");

test.describe("desktop", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("four destinations, in English and Chinese", async ({ page }) => {
    await page.goto("/?demo=maya");
    await expect(sections(page).locator("button[data-dest]")).toHaveCount(4);
    const names = async () => (await sections(page).locator("button[data-dest]").allInnerTexts()).map((t) => t.trim());
    expect(await names()).toEqual(["Today", "Money", "Plan", "Ask"]);
    await page.locator("header[data-vt-shell]").getByRole("button", { name: "切换到中文" }).click();
    expect(await names()).toEqual(["今天", "钱", "规划", "Ask"]);
  });

  test("Settings and Privacy live under the me menu", async ({ page }) => {
    await page.goto("/?demo=maya");
    await page.getByRole("button", { name: /^Me: settings and privacy/ }).click();
    await page.getByRole("menuitem", { name: "Privacy & data" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Privacy & data" })).toBeVisible();
    await expect(page).toHaveURL(/tab=privacy/);
  });
});

test.describe("phone", () => {
  test.use(IPHONE);

  test("bottom nav: Today, Money, Plan, Me, then the Ask orb — Ask keeps its name in Chinese (owner decision)", async ({ page }) => {
    // airy blue tab bar (owner, 2026-12-03): four text tabs in a capsule, Ask the round orb button at the end
    await page.goto("/?demo=maya");
    const names = () => sections(page).getByRole("button").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") ?? e.textContent?.trim()));
    await expect.poll(names).toEqual(["Today", "Money", "Plan", "Me", "Ask Plainsight"]);
    await page.getByRole("button", { name: "切换到中文" }).click();
    await expect.poll(names).toEqual(["今天", "钱", "规划", "我", "Ask Plainsight"]);
    await expect(sections(page)).not.toContainText("问问");
    await sections(page).getByRole("button", { name: "Ask Plainsight" }).click();
    await expect(page).toHaveURL(/tab=ask/);
    await expect(page.getByText("关于你的钱，想知道什么？")).toBeVisible();
  });

  test("Today opens on one composed screen: the pass ends just above the tab bar, and the page stays short", async ({ page }) => {
    for (const lang of ["en", "zh"]) {
      await page.addInitScript((l) => localStorage.setItem("plainsight.lang", l), lang);
      await page.goto("/?demo=maya");
      await expect(page.getByTestId("home-position")).toBeVisible();
      await expect(page.getByTestId("cash-planning")).toHaveJSProperty("open", false);
      // Keep both bank and activity summaries compact in either language.
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      // Owner, 2026-12-03: the first screen is one composition (figure, card stack, strip, pass), so the pass ends
      // on screen just above the tab bar, carrying the latest transaction. The page was capped at 1600px before
      // the first screen became a full screen of its own.
      const pass = (await page.getByTestId("pass-card").boundingBox())!;
      const bar = (await page.getByRole("navigation", { name: "Sections" }).last().boundingBox())!;
      expect(pass.y + pass.height, `${lang} pass ends above the tab bar`).toBeLessThanOrEqual(bar.y + 1);
      expect(bar.y - (pass.y + pass.height), `${lang} pass sits close to the tab bar`).toBeLessThan(48);
      await expect(page.getByTestId("pass-latest")).toBeInViewport({ ratio: 1 });
      expect(height, `${lang} Today height`).toBeLessThanOrEqual(2100);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    }
  });

  test("the two-week ribbon rides as water with buoys, a lowest flag, and unbroken amounts", async ({ page }) => {
    await page.goto("/?demo=maya");
    await page.getByTestId("cash-planning").locator(":scope > summary").click();
    const scroller = page.getByTestId("ribbon-scroll");
    await expect(scroller).toBeVisible();
    // More days fit past the bend: the water scrolls sideways on a phone.
    expect(await scroller.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    // Events are buoys on the surface, income green, the rest ink, sized by the payment.
    const buoys = scroller.locator("[data-buoy]");
    expect(await buoys.count()).toBeGreaterThan(3);
    expect(await scroller.locator('[data-buoy][data-kind="income"]').count()).toBeGreaterThan(0);
    expect(await scroller.locator('[data-buoy][data-tier="2"]').count()).toBeGreaterThan(0);
    // The single most valuable number carries the flag on the water.
    const flag = scroller.getByTestId("ribbon-low-flag");
    await expect(flag).toBeVisible();
    await expect(flag).toContainText("Lowest");
    // A buoy opens its day's detail, and amounts there stay on one line.
    await buoys.first().click();
    const detail = page.getByRole("region", { name: "The next two weeks" }).locator('[aria-live="polite"]');
    const heights = await detail.locator("[data-amount]").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
    expect(heights.length).toBeGreaterThan(0);
    for (const h of heights) expect(h).toBeLessThan(30);
  });

  test("the Chinese Ask header has no privacy-mode pill and stays tidy", async ({ page }) => {
    await zh(page);
    await page.goto("/?demo=maya&tab=ask");
    await expect(page.locator(".ask").getByText("Ask Plainsight")).toBeVisible();
    await expect(page.locator(".ask").getByText("私密", { exact: true })).toHaveCount(0);
  });

});

test("every old tab link redirects to its new home", async ({ page }) => {
  const cases: [string, RegExp, string | RegExp][] = [
    ["review", /tab=money&view=months/, "Monthly brief"],
    ["planner", /tab=plan&view=whatif/, "What if…"],
    ["recurring", /tab=money&view=bills/, "Bills & subscriptions"],
    ["accounts", /tab=money&view=accounts/, "Accounts"],
    ["activity", /tab=money&view=transactions/, "Transactions"],
    ["smoothing", /tab=plan&view=whatif/, "What if…"],
    ["home", /tab=home/, "Total net worth"],
  ];
  for (const [old, url, heading] of cases) {
    await page.goto(`/?demo=maya&tab=${old}`);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expect(page).toHaveURL(url);
  }
});

test("Today's number is the backend's, and the breakdown adds up to the cent", async ({ page, request }) => {
  const o = await (await request.post("/api/overview", { data: { source: "demo", persona_id: "maya" } })).json();
  const safe = o.cash.safe;
  expect(safe.cents).toBe(safe.cash_cents - safe.bills_cents - safe.tax_cents - safe.cushion_cents);
  await page.goto("/?demo=maya");
  await page.getByTestId("cash-planning").locator(":scope > summary").click();
  await expect(page.getByTestId("safe-figure")).toHaveText(money(safe.cents));
  await page.getByRole("button", { name: /^Safe to spend .*See how it's worked out/ }).click();
  const sheet = page.getByRole("dialog");
  const parts = await sheet.locator("[data-part]").evaluateAll((els) => els.map((e) => [e.getAttribute("data-part"), Number(e.getAttribute("data-cents"))] as [string, number]));
  const byKey = Object.fromEntries(parts);
  expect(byKey.safe).toBe(safe.cents);
  expect(parts.filter(([k]) => k !== "safe").reduce((s, [, c]) => s + c, 0)).toBe(byKey.safe);
  expect(Number.isInteger(byKey.safe)).toBe(true);
  await sheet.getByRole("button", { name: "Change cushion or taxes" }).click();
  // the cushion settings live inside What if now — the assumption block at its foot
  await expect(page.getByRole("heading", { level: 1, name: "What if…" })).toBeVisible();
});

test("no Paycheck anywhere in the four destinations", async ({ page }) => {
  const urls = ["tab=home", "tab=money&view=accounts", "tab=money&view=transactions", "tab=money&view=bills", "tab=money&view=months",
    "tab=plan&view=cushion", "tab=plan&view=goals", "tab=plan&view=debt", "tab=plan&view=whatif", "tab=plan&view=moves", "tab=ask"];
  for (const u of urls) {
    await page.goto(`/?demo=maya&${u}`);
    await expect(page.locator("main h1, main .ask").first()).toBeVisible();
    await expect(page.locator("body")).not.toContainText(/paycheck|发薪/i);
  }
});

test("short before payday, Today stays calm; an estimate says so", async ({ page }) => {
  // Since the cushion became a target, safe only goes negative for a real shortfall: bills before payday > cash.
  await page.route("**/api/overview", async (route) => {
    const res = await route.fetch();
    const o = await res.json();
    const s = o.cash.safe;
    s.bills_cents = s.cash_cents - s.tax_cents + 18_000; s.cushion_cents = 0; s.shortfall = true;   // $180 short
    s.cents = -18_000; s.per_day_cents = 0; s.provisional = true; s.provisional_reason = "Based on 41 days of history; it firms up after 60.";
    await route.fulfill({ response: res, json: o });
  });
  await page.goto("/?demo=maya");
  await page.getByTestId("cash-planning").locator(":scope > summary").click();
  const hero = page.getByTestId("safe-hero");
  await expect(hero).toContainText(/due before .+ are \$180 more than your cash\. Pay the essentials first/);
  await expect(hero.getByText("estimate", { exact: true })).toBeVisible();
  await expect(hero).toContainText("Based on 41 days of history");
  expect(await hero.evaluate((el) => !!el.querySelector(".text-destructive, [class*='text-red'], [class*='text-rose']"))).toBe(false);
});

test("on the first days of a month, Today offers last month in review", async ({ page }) => {
  await page.route("**/api/overview", async (route) => {
    const res = await route.fetch();
    const o = await res.json();
    o.as_of = "2026-12-02";
    await route.fulfill({ response: res, json: o });
  });
  await page.goto("/?demo=maya");
  await page.getByTestId("cash-planning").locator(":scope > summary").click();
  const card = page.getByTestId("month-card");
  await expect(card).toHaveText(/Your November in review/);
  await card.click();
  await expect(page.getByRole("heading", { level: 1, name: "Monthly brief" })).toBeVisible();
  await page.goto("/?demo=maya");
  await page.getByTestId("cash-planning").locator(":scope > summary").click();
  await page.getByRole("button", { name: "Dismiss the month in review" }).click();
  await expect(page.getByTestId("month-card")).toHaveCount(0);
});

test("the reveal's one question turns on taxes and the number follows", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button").filter({ hasText: "Maya" }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Your accounts at a glance" })).toBeVisible();
  await expect(dialog.getByTestId("reveal-question")).toBeHidden();
  await dialog.getByRole("button", { name: "Cash planning", exact: true }).click();
  await expect(dialog.getByTestId("reveal-question")).toBeVisible();
  const sent = page.waitForRequest((r) => r.url().endsWith("/api/overview") && !!r.postDataJSON()?.tax);
  await dialog.getByRole("button", { name: "Yes, I do" }).click();
  expect((await sent).postDataJSON().tax).toEqual({ self_employed: true, rate_pct: 25 });
  await expect(dialog.locator("[data-part=tax]")).toBeVisible();
  const parts = await dialog.locator("[data-part]").evaluateAll((els) => els.map((e) => Number(e.getAttribute("data-cents"))));
  const total = parts.reduce((s, c) => s + c, 0);
  await expect(dialog.getByTestId("reveal-figure")).toHaveText(money(total));
  // remembered on this device: the next visit sends it again, and doesn't ask twice
  await page.getByRole("button", { name: "See today" }).click();
  const again = page.waitForRequest((r) => r.url().endsWith("/api/overview"));
  await page.goto("/?demo=maya");
  expect((await again).postDataJSON().tax).toEqual({ self_employed: true, rate_pct: 25 });
});

// Screenshots for review: Today, Money, Plan and Ask, in English and Chinese, on a desktop and an iPhone 13.
test.describe("screenshots", () => {
  const dir = "../docs/screenshots/ia-2026-11";
  const pages: [string, string][] = [["today", "tab=home"], ["money", "tab=money&view=accounts"], ["plan", "tab=plan&view=cushion"], ["ask", "tab=ask"]];
  for (const [device, opts] of [["desktop", { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }], ["iphone13", IPHONE]] as const) {
    for (const lang of ["en", "zh"]) {
      test(`${device} ${lang}`, async ({ browser }) => {
        mkdirSync(dir, { recursive: true });
        const ctx = await browser.newContext(opts);
        await ctx.addInitScript((l) => localStorage.setItem("plainsight.lang", l), lang);
        const page = await ctx.newPage();
        for (const [name, q] of pages) {
          await page.goto(`/?demo=maya&${q}`);
          await expect(page.locator("main h1, main .ask").first()).toBeVisible();
          await page.waitForTimeout(1200);
          await page.screenshot({ path: `${dir}/${name}-${lang}-${device}.png`, fullPage: true });
        }
        await ctx.close();
      });
    }
  }
});

test("a per-day figure shows only when the next income date is predicted", async ({ page, request }) => {
  // Maya's retainer is on a fortnightly rhythm now, so her demo anchors on the next income — the flagship path.
  // The 30-day fallback (no per-day figure) is still covered in backend/tests/test_safe_to_spend.py.
  const maya = (await (await request.post("/api/overview", { data: { source: "demo", persona_id: "maya" } })).json()).cash.safe;
  expect(maya.until_kind).toBe("income");
  await page.goto("/?demo=maya");
  await page.getByTestId("cash-planning").locator(":scope > summary").click();
  await expect(page.getByTestId("safe-figure")).toBeVisible();
  if (maya.days >= 5) {
    await expect(page.getByText(/ a day/).first()).toBeVisible();
  }
  await expect(page.getByTestId("safe-hero").locator("button[data-cover='bills']")).toBeVisible();

  const priya = (await (await request.post("/api/overview", { data: { source: "demo", persona_id: "priya" } })).json()).cash.safe;
  expect(priya.until_kind).toBe("income");
  expect(priya.days).toBeGreaterThanOrEqual(1);
  await page.goto("/?demo=priya");
  await page.getByTestId("cash-planning").locator(":scope > summary").click();
  await expect(page.getByTestId("safe-figure")).toBeVisible();
  // A daily pace reads naturally only when the window is long enough for one: five days or more.
  // Over a shorter window the total is the honest, intuitive frame — not an absurd-sounding daily rate.
  if (priya.days >= 5) {
    await expect(page.getByText(/ a day/).first()).toBeVisible();
  } else {
    await expect(page.getByText(/ a day/)).toHaveCount(0);
  }
});
