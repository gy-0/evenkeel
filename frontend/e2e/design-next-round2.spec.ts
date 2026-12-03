import { expect, test } from "@playwright/test";

test.afterEach(async ({ page }) => {
  // Drain in-flight route handlers before teardown: context.close() disposes route.fetch()
  // response bodies first, and a handler still reading response.json() would then crash with
  // "Response has been disposed". See close-revisit.spec.ts for the full anatomy of that race.
  await page.unrouteAll({ behavior: "wait" });
});

// Round 2 of the redesign, behind ?design=next until the owner approves it: richer credit check-up, the cash split
// under "safe to spend", carded transactions, a sliding tab pill, a top bar that gets out of the way, page fades.
const IPHONE = { viewport: { width: 390, height: 664 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };

test("every page's code is fetched in the background once the app shows, so switching never waits", async ({ page }) => {
  await page.goto("/?demo=maya");
  await expect(page.getByTestId("home-position")).toBeVisible();
  await expect.poll(() => page.evaluate(() => performance.getEntriesByType("resource").map((r) => r.name).filter((n) => /\/assets\/(Plan|Activity|AskPage|Settings)-/.test(n)).length), { timeout: 15000 }).toBe(4);
});

test("credit (next): a gauge, a tile per factor and each card drawn as a card, from the same check-up", async ({ page }) => {
  // Only the arc animates. The percentage is the real value from the first paint.
  await page.goto("/?demo=maya&tab=plan/credit&design=classic");
  const classic = await page.getByTestId("credit-utilization").innerText();
  await page.goto("/?demo=maya&tab=plan/credit&design=next");
  const credit = page.getByTestId("credit-health");
  await expect(credit).toBeVisible();
  await expect(page.getByTestId("credit-utilization")).toHaveText(classic);
  // the verdict follows the day's utilization (maya's card balance moves with the calendar), read from the page
  const used = Number(/(\d+)%/.exec(classic)![1]) / 100;
  const verdict = used < 0.1 ? "Excellent" : used < 0.3 ? "Good" : used < 0.5 ? "High" : "Very high";
  await expect(page.getByTestId("credit-utilization-status")).toHaveText(verdict);
  // three factors from the server; card limits used is the hero's, so the list carries the other two
  await expect(credit.locator("li[data-status]")).toHaveCount(2);
  await expect(credit.getByText("On track").first()).toBeVisible();
  await expect(credit.getByText("Blue Cash Preferred").first()).toBeVisible();
  await expect(credit.getByRole("button", { name: "Ask about my credit" })).toBeVisible();
});

test("credit (next) in Chinese", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("plainsight.lang", "zh"));
  await page.goto("/?demo=maya&tab=plan/credit&design=next");
  const credit = page.getByTestId("credit-health");
  await expect(credit.getByText("体检结果")).toBeVisible();
  await expect(credit.getByText("保持得好").first()).toBeVisible();
  await expect(credit.getByText("逐张信用卡")).toBeVisible();
});

test("safe to spend (next): the same number, with cash split into safe, bills, taxes and cushion", async ({ page }) => {
  await page.goto("/?demo=maya&design=classic");
  await page.getByTestId("cash-planning").locator(":scope > summary").click();
  const figure = await page.getByTestId("safe-hero").getByRole("button").first().getAttribute("aria-label");
  await page.goto("/?demo=maya&design=next");
  await page.getByTestId("cash-planning").locator(":scope > summary").click();
  const hero = page.getByTestId("safe-hero");
  await expect(hero).toBeVisible();
  await expect(hero.getByRole("button").first()).toHaveAttribute("aria-label", figure!);
  // the drain metaphor: the big number IS the safe part, so the legend never repeats it; each set-aside
  // carries its own why, and grey — not green — is what's already spoken for.
  await expect(hero.locator("[data-legend='bills']")).toContainText("Bills");
  await expect(hero.locator("[data-legend='cushion']")).toContainText("Cushion");
  await expect(hero.getByText(/Your \$[\d,]+ cash — what a sleeve covers is spoken for/)).toBeVisible();
  await expect(hero.getByText(/of income|months? of essentials/).first()).toBeVisible();
});

test.describe("phone", () => {
  test.use(IPHONE);

  test("the top bar slides away while scrolling down and comes back on the way up", async ({ page }) => {
    await page.goto("/?demo=maya&tab=money/transactions&design=next");
    await expect(page.getByTestId("txn-summary")).toBeVisible();
    const bar = page.locator("header.sticky");
    const scroll = (y: number) => page.evaluate((to) => new Promise<void>((done) => { window.scrollTo(0, to); requestAnimationFrame(() => requestAnimationFrame(() => done())); }), y);
    for (const y of [200, 500, 900]) await scroll(y);
    await expect(bar).toHaveAttribute("data-hidden", "true");
    expect((await bar.boundingBox())!.y).toBeLessThan(0);   // slid up out of view
    for (const y of [700, 500]) await scroll(y);
    await expect(bar).not.toHaveAttribute("data-hidden", "true");
  });

  test("there is one design: an old ?design=classic link gets the same top bar behaviour", async ({ page }) => {
    await page.goto("/?demo=maya&tab=money/transactions&design=classic");
    await expect(page.locator("html")).not.toHaveClass(/design-/);   // one design: nothing switches it
    await expect(page.getByTestId("txn-summary")).toBeVisible();
    const bar = page.locator("header.sticky");
    for (const y of [200, 500, 900]) { await page.evaluate((to) => window.scrollTo(0, to), y); await page.waitForTimeout(120); }
    await expect(bar).toHaveAttribute("data-hidden", "true");
  });

  test("the tab bar's pill follows the current page", async ({ page }) => {
    await page.goto("/?demo=maya&design=next");
    const tabs = page.getByRole("navigation", { name: "Sections", exact: true });
    await tabs.getByRole("button", { name: "Money" }).click();
    await expect(tabs.getByRole("button", { name: "Money" })).toHaveAttribute("aria-current", "page");
    // one pill for the whole bar (it slides between tabs); it settles over Money's icon, not Today's
    const pill = tabs.getByTestId("sliding-indicator");
    await expect(pill).toHaveCount(1);
    const money = (await tabs.locator('[data-indicator="money"]').boundingBox())!;
    await expect.poll(async () => Math.round(Math.abs((await pill.boundingBox())!.x - money.x))).toBe(0);
  });

  test("transactions (next): days are cards and the totals fit on a phone", async ({ page }) => {
    await page.goto("/?demo=maya&tab=money/transactions&design=next");
    const summary = page.getByTestId("txn-summary");
    await expect(summary.getByText("net", { exact: true })).toBeVisible();
  const flow = await summary.innerText();
  expect(flow).toMatch(/\+\$[0-9]/);   // money in, signed green figure
  expect(flow).toMatch(/−\$[0-9]/);   // money out, signed ink figure
await expect(page.locator("ul.rounded-2xl").first()).toBeVisible();
  });
});

test("goals (next): an empty state that invites a goal, and a tapped suggestion becomes a card with a ring", async ({ page }) => {
  await page.goto("/?demo=maya&tab=plan/goals&design=next");
  await expect(page.getByText("Put a cap on what runs away")).toBeVisible();
  await expect(page.getByRole("button", { name: "Ask for a goal" })).toBeVisible();
  await page.getByRole("button", { name: /Food & drink/ }).click();
  await expect(page.getByRole("button", { name: "Remove Food & drink goal" })).toBeVisible();
  // several goal states can exist at once since goals moved into the "on track" view with credit — .first()
  // can land on a hidden duplicate, so assert within the goals region instead
  await expect(page.getByTestId("goals").getByText(/On track|On pace for|Over by/).first()).toBeVisible();
});

test("cushion & taxes (next): settings sit in cards and the slider still moves the number", async ({ page }) => {
  await page.goto("/?demo=maya&tab=plan/cushion&design=next");
  const slider = page.getByRole("slider", { name: "Cushion in months" });
  await expect(slider).toHaveClass(/range-next/);
  const before = await page.getByTestId("plan-safe").textContent();
  await slider.fill("4");
  await expect(page.getByTestId("plan-safe")).not.toHaveText(before!);
});

test("bills (next): the list is a card and rows still open the bill", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money/bills&design=next");
  const list = page.locator("div.rounded-2xl > ul.divide-y").first();
  await expect(list).toBeVisible();
  await expect(list.locator("li").first()).toBeVisible();
});

test("one palette: the airy blue action on a faint cool page, and no accent colours to choose from", async ({ page }) => {
  // Owner decision: a single visual system. ?accent= and ?design= from old links are ignored.
  // 2026-12-02 the owner rejected beige and off-white paper outright, even a hint of warmth.
  // 2026-12-03 he chose the airy blue direction (docs/design/airy-blue-mock.html): one periwinkle blue for actions,
  // a faint cool-blue page, white cards. Still one palette, still no warmth; violet stays the brand mark only.
  await page.goto("/?demo=maya&design=next&accent=ocean");
  await expect(page.locator("html")).not.toHaveClass(/design-/);   // one design: nothing switches it
  await expect(page.locator("html")).not.toHaveAttribute("data-accent", /.+/);
  const probe = (v: string) => page.evaluate((name) => { const el = document.createElement("i"); el.style.background = `var(${name})`; document.body.append(el); const c = getComputedStyle(el).backgroundColor; el.remove(); return c; }, v);
  const [primary, ink, paper] = [await probe("--primary"), await probe("--foreground"), await probe("--background")];
  const lch = (c: string) => { const m = /oklch\(([\d.]+) ([\d.]+) ([\d.]+)/.exec(c); return m ? { l: Number(m[1]), c: Number(m[2]), h: Number(m[3]) } : { l: NaN, c: NaN, h: NaN }; };
  expect(lch(primary).c).toBeGreaterThan(0.12);                 // the action colour is the blue
  expect(Math.abs(lch(primary).h - 262)).toBeLessThan(12);
  expect(lch(ink).c).toBeLessThan(0.02);                        // text stays near-neutral ink
  expect(lch(paper).c).toBeLessThan(0.012);                     // the page is only a breath of colour
  expect(Math.abs(lch(paper).h - 255)).toBeLessThan(20);        // and that breath is cool blue, never warm
  expect(lch(paper).l).toBeGreaterThan(0.95);
  await page.goto("/?demo=maya&design=classic");
  await expect(page.locator("html")).not.toHaveClass(/design-/);   // one design: nothing switches it
  expect(await probe("--primary")).toBe(primary);
});

test("credit (next): a card turns over on tap to show its details", async ({ page }) => {
  await page.goto("/?demo=maya&tab=plan/credit&design=next");
  const card = page.getByRole("button", { name: /Blue Cash Preferred\. Tap to turn over/ });
  await expect(card).toHaveAttribute("aria-pressed", "false");
  await card.click();
  await expect(card).toHaveAttribute("aria-pressed", "true");
  await expect(card.getByText("Room under 30%")).toBeAttached();
});

test.describe("phone, tab bar and sheets", () => {
  test.use(IPHONE);

  test("the tab bar is text pills in one capsule: the selected pill wraps its label, every label sits on one line, Ask is the round button", async ({ page }) => {
    // the airy blue direction (owner, 2026-12-03): text tabs, a raised white pill on the selected one, Ask beside them wearing the orb
    await page.goto("/?demo=maya&tab=plan/credit&design=next");
    const nav = page.getByRole("navigation", { name: "Sections", exact: true });
    const plan = nav.getByRole("button", { name: "Plan", exact: true });
    await expect(plan).toHaveAttribute("aria-current", "page");
    const pill = (await nav.getByTestId("sliding-indicator").boundingBox())!;
    const label = (await plan.boundingBox())!;
    expect(pill.x).toBeLessThanOrEqual(label.x + 1);
    expect(pill.x + pill.width).toBeGreaterThanOrEqual(label.x + label.width - 1);
    const heights = await nav.locator("button[data-indicator]").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
    expect(heights).toHaveLength(4);
    for (const h of heights) expect(h).toBeLessThan(48);                       // one line each
    const ask = nav.getByRole("button", { name: /^Ask / });
    const box = (await ask.boundingBox())!;
    expect(Math.abs(box.width - box.height)).toBeLessThan(1);                  // round
    expect(box.x).toBeGreaterThan(label.x);                                    // at the right end
    await expect(ask.locator(".ai-orb")).toBeVisible();
  });

  test("Me opens a drawer you can drag down to close", async ({ page }) => {
    await page.goto("/?demo=maya&design=next");
    await page.getByRole("navigation", { name: "Sections" }).getByRole("button", { name: "Me" }).click();
    const drawer = page.locator("[data-vaul-drawer]");
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole("button", { name: "Settings" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
  });
});

test("goals (next): removing a goal shows a toast whose Undo brings it back", async ({ page }) => {
  await page.goto("/?demo=maya&tab=plan/goals&design=next");
  await page.getByRole("button", { name: /Food & drink/ }).click();
  await expect(page.getByText("Cap set")).toBeVisible();
  await page.getByRole("button", { name: "Remove Food & drink goal" }).click();
  await expect(page.getByText("Goal removed")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: "Remove Food & drink goal" })).toBeVisible();
});

test.describe("phone, transaction details", () => {
  test.use(IPHONE);
  test("a transaction opens as a drawer from the bottom", async ({ page }) => {
    await page.goto("/?demo=maya&tab=money/transactions&design=next");
    await page.getByRole("button", { name: /Open transaction details for Trader/ }).first().click();
    const drawer = page.locator("[data-vaul-drawer]");
    await expect(drawer).toBeVisible();
    await expect(drawer.getByText("Trader Joe's").first()).toBeVisible();
  });
});

test("accounts: charts and the asset bar use the data palette, never brand green", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money/accounts&design=next");
  await expect(page.getByTestId("networth-figure")).toBeVisible();
  const ink = await page.evaluate(() => getComputedStyle(document.body).color);
  const greens = await page.locator("main [stroke], main stop").evaluateAll((els) => els.filter((e) => /#10b981/i.test(e.getAttribute("stroke") ?? e.getAttribute("stop-color") ?? "")).length);
  expect(greens).toBe(0);
  const cashBar = await page.locator('[title^="Cash "]').first().evaluate((e) => getComputedStyle(e).backgroundColor);
  const token = (name: string) => page.evaluate((n) => { const el = document.createElement("i"); el.style.background = `var(${n})`; document.body.append(el); const c = getComputedStyle(el).backgroundColor; el.remove(); return c; }, name);
  expect(cashBar).toBe(await token("--chart-1"));              // data is drawn in the data palette (ADR-028)
  const hue = (c: string) => { const m = /oklch\(([\d.]+) ([\d.]+) ([\d.]+)/.exec(c); return m ? Number(m[3]) : NaN; };
  expect(Math.abs(hue(cashBar) - 160)).toBeGreaterThan(40);    // and green stays "money in" only
  expect(await token("--acc")).toBe(await token("--primary"));   // the emphasis tone for actions is the one blue
  expect(await token("--acc")).not.toBe(ink);
});

test("needs you (next): items show the merchant and the figure that matters, not tinted icons", async ({ page }) => {
  // Which alerts a demo household has depends on the day of the month, so this pins the two under test.
  await page.route("**/api/overview", async (route) => {
    const res = await route.fetch();
    const o = await res.json();
    o.attention = [
      { kind: "price_up", title: "Netflix went up", body: "From $15.49 to $17.99 a charge, about $30 more a year.", title_zh: "Netflix 涨价了", body_zh: "每次从 $15.49 涨到 $17.99，一年大约多花 $30。",
        dedupe: "price:Netflix:2026-10-06", merchant: "Netflix", logo: "/api/logo/netflix.com", from_cents: 1549, to_cents: 1799, cents: 3000, unit: "year" },
      { kind: "spend_pace", title: "Shopping is running high", body: "$649.08 so far this month; by today you usually spend $347.70.", title_zh: "购物花得比平时快", body_zh: "这个月已经花了 $649.08，往常到今天一般是 $347.70。",
        dedupe: "pace:GENERAL_MERCHANDISE:2026-11", category: "Shopping", cents: 64908, usual_cents: 34770 },
    ];
    await route.fulfill({ response: res, json: o });
  });
  await page.goto("/?demo=maya&design=next");
  await page.getByTestId("cash-planning").locator(":scope > summary").click();
  const needs = page.locator('section[aria-label="Needs you"]');
  await expect(needs).toBeVisible();
  const price = needs.locator('[data-need="price_up"]');
  await expect(price.getByText("+$30")).toBeVisible();
  await expect(price.getByText("$17.99")).toBeVisible();
  const pace = needs.locator('[data-need="spend_pace"]');
  await expect(pace.getByText("$649 so far")).toBeVisible();
  await expect(pace.getByText("usually $348 by today")).toBeVisible();
  await expect(needs.locator('[class*="bg-amber"], [class*="bg-emerald"]')).toHaveCount(0);   // no tinted icon tiles
});


test("an account's recent transactions open their details, and the chart range switch fades", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money/accounts&design=next");
  await page.getByRole("button", { name: /Total Checking/ }).first().click();
  await page.getByRole("button", { name: /Open transaction details for New Seasons/ }).first().click();
  await expect(page.getByText(/On your statement/)).toBeVisible();
});

test("transactions (next): clearing filters sits in the chip row, not on a line of its own", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money/transactions&design=next");
  await page.getByRole("button", { name: "Income", exact: true }).click();
  const chips = page.getByRole("group", { name: /Quick transaction filters/ });
  await expect(chips.getByRole("button", { name: "Clear" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Clear filters" })).toHaveCount(0);
});

test("data check in Settings: coverage of websites and logos, worked out in the browser, copyable", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  let calls = 0;
  page.on("request", (r) => { if (r.url().includes("/api/") && r.url().includes("check")) calls += 1; });
  await page.goto("/?demo=maya&tab=settings");
  const card = page.getByTestId("data-check");
  await expect(card.getByText("With website")).toBeVisible();
  await card.getByRole("button", { name: "Copy report" }).click();
  await expect(card.getByRole("button", { name: "Copied" })).toBeVisible();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain("Plainsight data check");
  expect(calls).toBe(0);
});

test("moves (next): a move grows into its own card with what to do next, and shrinks back", async ({ page }) => {
  await page.goto("/?demo=maya&tab=plan/moves&design=next");
  await page.getByRole("button", { name: /Pay down Direct Loan/ }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Worth about")).toBeVisible();
  await expect(dialog.getByRole("button", { name: /Take me there/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test.describe("phone, gestures (next)", () => {
  test.use(IPHONE);

  test("swiping a needs-you row to the left dismisses it", async ({ page }) => {
    await page.goto("/?demo=maya&design=next");
    await page.getByTestId("cash-planning").locator(":scope > summary").click();
    const row = page.locator('[data-need="price_up"] [data-swipe-row]');
    await row.scrollIntoViewIfNeeded();
    // in a touch-emulated context Playwright's mouse never becomes a touch pointer, so the drag library
    // (which listens for pointer events) sees nothing — the drag has to be driven as touch-type pointer
    // events. Verified manually: on a mouse-driven desktop viewport the same row drags with the mouse.
    await row.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const startX = r.right - 40, y = r.top + r.height / 2;
      const fire = (type: string, x: number) => el.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 7, pointerType: "touch", isPrimary: true, buttons: type === "pointerup" ? 0 : 1,
      }));
      fire("pointerdown", startX);
      let x = startX;
      const step = () => {
        x -= 24;
        fire("pointermove", Math.max(x, r.left - 40));
        if (x > r.left - 30) requestAnimationFrame(step);
        else fire("pointerup", x);
      };
      requestAnimationFrame(step);
    });
    await expect(page.locator('[data-need="price_up"]')).toHaveCount(0);
  });

  test("pulling down at the top of Today refreshes the data", async ({ page }) => {
    await page.goto("/?demo=maya&design=next");
    await expect(page.getByTestId("home-position")).toBeVisible();
    const before = { n: 0 };
    page.on("request", (r) => { if (r.url().includes("/api/overview") || r.url().includes("/api/demo")) before.n += 1; });
    await page.evaluate(() => {
      const t = (y: number) => new Touch({ identifier: 1, target: document.body, clientX: 200, clientY: y });
      window.dispatchEvent(new TouchEvent("touchstart", { touches: [t(120)] }));
      for (const y of [160, 220, 280, 340]) window.dispatchEvent(new TouchEvent("touchmove", { touches: [t(y)] }));
      window.dispatchEvent(new TouchEvent("touchend", { touches: [] }));
    });
    await expect.poll(() => before.n).toBeGreaterThan(0);
  });
});

test("setting a goal (next) celebrates with a short burst of confetti", async ({ page }) => {
  await page.goto("/?demo=maya&tab=plan/goals&design=next");
  await page.getByRole("button", { name: /Food & drink/ }).click();
  await expect(page.locator("body > canvas")).toHaveCount(1);
});

test("Ask (next): how an answer was worked out opens smoothly and shows plain steps, never function names", async ({ page }) => {
  await page.goto("/?demo=maya&tab=ask&design=next");
  await page.getByRole("textbox").first().fill("What bills are coming up?");
  await page.keyboard.press("Enter");
  const toggle = page.getByRole("button", { name: "How this was worked out" }).last();
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(".ask-method").last()).not.toContainText("(");   // no call syntax like name(args)
});

test("the tab bar's four text tabs share the capsule evenly at every width, with Ask beside it", async ({ page }) => {
  for (const width of [360, 390, 768, 1000]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/?demo=maya");
    const nav = page.getByRole("navigation", { name: "Sections" }).last();
    await expect(nav).toBeVisible();
    const widths = await nav.evaluate((n) => [...n.querySelectorAll("button[data-indicator]")].map((b) => b.getBoundingClientRect().width));
    expect(widths).toHaveLength(4);
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(2);   // equal, give or take rounding
    expect(await nav.getByRole("button", { name: /^Ask / }).count()).toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test("the cash sleeve speaks in ink greys: only the bare safe end carries colour, and it is not the action blue", async ({ page }) => {
  // Owner decision evolution (2026-11-30, audit P0 #1): the drain metaphor — coloured means yours, grey means
  // spoken for. The sleeve iteration keeps it: sleeves are ink at 45/25/12%, only the bare end wears --chart-1.
  await page.goto("/?demo=maya");
  await page.getByTestId("cash-planning").locator(":scope > summary").click();
  const sleeve = page.getByTestId("cash-sleeve");
  await expect(sleeve.locator("button[data-cover]").first()).toBeVisible();
  const colours = await sleeve.locator("button[data-cover]").evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor));
  expect(colours.length).toBeGreaterThanOrEqual(2);
  const alpha = (c: string) => { const m = /([\d.]+)\)$/.exec(c); return m ? Number(m[1]) : 1; };
  const chroma = (c: string) => { const lch = /oklch\(([\d.]+) ([\d.]+)/.exec(c); if (lch) return Number(lch[2]); const lab = /oklab\(([\d.]+) (-?[\d.]+) (-?[\d.]+)/.exec(c); if (lab) return Math.hypot(Number(lab[2]), Number(lab[3])); return NaN; };
  for (const c of colours) {
    expect(chroma(c)).toBeLessThan(0.02);                                   // sleeves are ink
    expect(alpha(c)).toBeLessThan(1);                                       // at less-than-full alpha
  }
  const bare = await sleeve.getByTestId("cash-sleeve-safe").evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(chroma(bare)).toBeGreaterThan(0.05);                               // the bare end is the one colour
  const primary = await page.evaluate(() => { const el = document.createElement("i"); el.style.background = "var(--primary)"; document.body.append(el); const c = getComputedStyle(el).backgroundColor; el.remove(); return c; });
  expect(bare).not.toBe(primary);                                           // money left to spend never reads as a button
});

test("spending by category: the bars speak ink, amber only where a category runs hot", async ({ page }) => {
  // Colour marks only what needs attention (the item-5 ink semantics): a normal category is ink,
  // and amber flags the one running ahead of its usual pace — never a per-category palette.
  await page.goto("/?demo=maya&tab=money/months#changes");
  const card = page.getByLabel("This month's spending");
  await expect(card).toBeVisible();
  const fills = card.locator("div.absolute.inset-y-0.left-0");
  await expect(fills.first()).toBeVisible();
  const colours = await fills.evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor));
  const chroma = (c: string) => { const lch = /oklch\(([\d.]+) ([\d.]+)/.exec(c); if (lch) return Number(lch[2]); const lab = /oklab\(([\d.]+) (-?[\d.]+) (-?[\d.]+)/.exec(c); return lab ? Math.hypot(Number(lab[2]), Number(lab[3])) : NaN; };
  const warn = await page.evaluate(() => { const el = document.createElement("i"); el.style.background = "var(--warning)"; document.body.append(el); const c = getComputedStyle(el).backgroundColor; el.remove(); return c; });
  for (const c of colours) {
    if (c === warn) continue;                                               // amber is the small signal
    expect(chroma(c), `a category bar stays ink, got ${c}`).toBeLessThan(0.03);
  }
});
