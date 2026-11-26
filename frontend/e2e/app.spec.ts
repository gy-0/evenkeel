import { expect, test, type Page } from "@playwright/test";

const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "Sections" }).first().getByRole("button", { name: new RegExp(`^${name}`) });

test("welcome screen offers the demo households", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "All your money, in plain sight." })).toBeVisible();
  await expect(page.getByText("Maya", { exact: false }).first()).toBeVisible();
});


test("landing hero uses the live demo snapshot", async ({ page }) => {
  await page.goto("/");
  const snap = await page.evaluate(async () => (await fetch("/api/demo_snapshot/maya")).json());
  const money = (cents: number) => "$" + (Math.abs(cents) / 100).toLocaleString("en-US", { maximumFractionDigits: 0 });
  const hero = page.locator('[aria-label^="Six accounts at five banks"]');
  await expect(hero).toContainText(money(snap.net_cents), { timeout: 8000 });
  await expect(hero).toContainText(money(snap.safe_cents));
  await expect(hero).toContainText(money(snap.due_30_cents));
});


test("landing product examples use the live demo snapshot", async ({ page }) => {
  await page.goto("/");
  const snapshot = await page.evaluate(async () => (await fetch("/api/demo_snapshot/maya")).json());
  await page.locator("#product").scrollIntoViewIfNeeded();
  const dollars = snapshot.paycheck_cents / 100, digits = dollars % 1 ? 2 : 0;
  const paycheck = "$" + dollars.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  await expect(page.getByText(paycheck)).toBeVisible();
});

test("pricing only promises the shipped Plus differences", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#pricing")).toContainText("Everything in Free, with the limits lifted.");
  await expect(page.locator("#pricing")).toContainText("Ask answers");
  await expect(page.locator("#pricing")).toContainText("Unlimited");
  await expect(page.locator("#pricing")).not.toContainText("Share with a partner");
  await expect(page.locator("#product")).not.toContainText("Plus");

  await page.goto("/?demo=maya&tab=smoothing");
  await expect(page.getByRole("heading", { name: "Paycheck" })).toBeVisible();
  await expect(page.locator("main")).not.toContainText("PLUS");
});

test("the comparison table is precise about volatile competitor pricing", async ({ page }) => {
  await page.goto("/");
  const compare = page.locator("section", { has: page.getByRole("heading", { name: "How Plainsight compares" }) }).last();
  await expect(compare).toContainText("Official pricing pages checked November 25, 2026");
  await expect(compare).toContainText("annualizes the $7–14 choose-your-price Premium tier");
  await expect(compare).not.toContainText("Only on Plainsight");
});

test("the landing Ask demo loads live calculated examples", async ({ page }) => {
  const responsePromise = page.waitForResponse((r) => r.url().includes("/api/demo_ask_examples/maya") && r.status() === 200);
  await page.goto("/");
  const response = await responsePromise;
  const data = await response.json();
  expect(data.examples).toHaveLength(3);
  expect(data.examples[0].answer).toMatch(/\$[\d,]+\.\d{2}/);  // real figures; the wording shifts with the demo's date
  await expect(page.getByLabel("Ask Plainsight, playing example questions")).toBeVisible();
});

test("free tools format money and explain their arithmetic", async ({ page }) => {
  await page.goto("/");
  await page.locator("#tools").scrollIntoViewIfNeeded();
  const savings = page.getByLabel("Savings you could spend");
  await expect(savings).toHaveValue("12,000");
  await savings.fill("2000");
  await expect(page.getByText(/0\.2 months of essentials/)).toBeVisible();
  await expect(page.getByText("How this was worked out:")).toBeVisible();
});

test("health answers render as a clear visual report", async ({ page }) => {
  await page.goto("/?demo=maya");
  const input = page.getByLabel("Your question");
  await input.scrollIntoViewIfNeeded();
  await input.fill("How am I doing financially?");
  await input.press("Enter");
  await expect(page.getByText("Where a typical month's income goes")).toBeVisible();
  await expect(page.getByText("total income", { exact: true })).toBeVisible();
  await expect(page.getByText("Months of essentials your cash covers")).toBeVisible();
});

test("the FAQ opens with the bank-safety answer visible", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText(/bank login goes to Plaid, never to us/)).toBeVisible();
  await expect(page.getByText(/keeps no copy of the conversation/)).toBeHidden();
  await page.goto("/zh");
  await expect(page.getByText("连接银行安全吗？")).toBeVisible();
});

test("every footer link resolves to a real destination", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "GitHub" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "API reference" })).toBeVisible();
  const bottom = await page.evaluate(() => {
    window.scrollTo(0, document.body.scrollHeight);
    return window.scrollY;
  });
  await page.getByRole("button", { name: "Demo" }).last().click();
  // Headless Chromium throttles long smooth-scroll animations, so assert the wiring
  // (scroll moving toward the demos section) rather than the finished animation.
  await expect.poll(async () => page.evaluate(() => window.scrollY)).toBeLessThan(bottom - 400);
});

test("interest questions answer with per-account costs and their method", async ({ page }) => {
  await page.goto("/?demo=maya");
  const input = page.getByLabel("Your question");
  await input.scrollIntoViewIfNeeded();
  await input.fill("how much interest am I paying on my credit card?");
  await input.press("Enter");
  await expect(page.getByText("A year of interest, account by account")).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(/24\.49/).first()).toBeVisible();
});

test("paycheck tabs stay inside the viewport on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?demo=maya&tab=smoothing");
  const list = page.getByRole("tablist").first();
  await expect(list).toBeVisible();
  const box = await list.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  // every tab can be scrolled into view and clicked
  await page.getByRole("tab", { name: "Taxes" }).click();
  await expect(page.getByRole("tab", { name: "Taxes" })).toHaveAttribute("data-state", "active");
});

test("the app is installable as a PWA shell without caching account data", async ({ page }) => {
  await page.goto("/?demo=maya");
  const manifest = await page.evaluate(async () => (await fetch("/manifest.webmanifest")).json());
  expect(manifest.display).toBe("standalone");
  expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === "maskable")).toBe(true);
  await expect.poll(async () => page.evaluate(async () => Boolean(await navigator.serviceWorker.getRegistration()))).toBe(true);
  const worker = await page.evaluate(async () => (await fetch("/sw.js")).text());
  expect(worker).toContain('url.pathname.startsWith("/api/")');
  await expect.poll(async () => page.evaluate(async () => Boolean((await navigator.serviceWorker.ready).active))).toBe(true);
  const cachedPaths = await page.evaluate(async () => {
    const names = await caches.keys();
    const cache = await caches.open(names[0]);
    return (await cache.keys()).map((request) => new URL(request.url).pathname);
  });
  expect(cachedPaths).toContain("/");
  expect(cachedPaths.some((path: string) => path.startsWith("/api/"))).toBe(false);
  await page.context().setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "All your money, in plain sight." })).toBeVisible();
  await page.context().setOffline(false);
});

test("opening a demo explains what Plainsight found before the overview", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button").filter({ hasText: "Maya" }).first().click();
  const dialog = page.getByRole("dialog").filter({ hasText: "Here's what Plainsight found." });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/\d+ transactions/)).toBeVisible();
  await page.getByRole("button", { name: "Explore the Overview" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /^Good (morning|afternoon|evening)\.$/ })).toBeVisible();
});

test("demo household loads and every section renders", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?demo=maya");
  await expect(page.getByText("Net worth").first()).toBeVisible();
  for (const [name, heading] of [["Accounts", "Accounts"], ["Transactions", "Transactions"], ["Recurring", "Recurring"], ["Paycheck", "Paycheck"], ["Settings", "Settings"], ["Overview", /^Good (morning|afternoon|evening)\.$/]] as [string, string | RegExp][]) {
    await nav(page, name).click();
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test("planner stays reachable from the phone tab bar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?demo=maya");
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: /Planner/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Planner & scenarios" })).toBeVisible();
});

test("net worth chart: axes, ranges and scrubbing", async ({ page }) => {
  await page.goto("/?demo=maya");
  await page.getByRole("button", { name: /Net worth/ }).first().click();
  const card = page.getByRole("dialog").locator("[data-slot=card]").first();
  const ticks = card.locator(".recharts-cartesian-axis-tick-value");
  await expect(ticks.filter({ hasText: /^\$\d+k$/ }).first()).toBeVisible();
  await card.getByRole("radio", { name: "1Y" }).click();
  await expect(card.getByText("past year")).toBeVisible();
  const box = (await card.locator(".recharts-surface").first().boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height / 2);
  await expect(card.getByText(/^since /)).toBeVisible();
});

test("account names stay untruncated on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?demo=maya&tab=accounts");
  const row = page.getByRole("button", { name: /Total Checking/ }).first();
  await expect(row).toBeVisible();
  const overflow = await row.locator("p").first().evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  const changeBox = await row.getByText(/30d/).boundingBox();
  const orbBox = await page.getByLabel("Ask Plainsight").boundingBox();
  expect(changeBox && orbBox).toBeTruthy();
  const overlap = Math.max(0, Math.min(changeBox!.x + changeBox!.width, orbBox!.x + orbBox!.width) - Math.max(changeBox!.x, orbBox!.x))
    * Math.max(0, Math.min(changeBox!.y + changeBox!.height, orbBox!.y + orbBox!.height) - Math.max(changeBox!.y, orbBox!.y));
  expect(overlap).toBe(0);
});

test("accounts span several banks and open into a detail panel", async ({ page }) => {
  await page.goto("/?demo=maya&tab=accounts");
  await expect(page.getByText(/at 5 institutions/)).toBeVisible();
  await page.getByRole("radio", { name: "By institution" }).click();
  await expect(page.getByRole("heading", { name: /Fidelity/ })).toBeVisible();
  await page.getByRole("button", { name: /Blue Cash Preferred/ }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText("Recent transactions")).toBeVisible();
  await expect(sheet.getByText("APR")).toBeVisible();
  await sheet.getByRole("button", { name: /View all/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Transactions" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Account" })).toContainText("Blue Cash Preferred");
});

test("Ask holds a conversation: answers, follow-ups and history", async ({ page }) => {
  await page.goto("/?demo=maya");
  const ask = page.locator(".ask");
  await ask.getByRole("button", { name: "What am I paying for subscriptions?" }).click();
  await expect(ask.locator(".ask-turn.latest .ask-head [aria-label]")).toHaveAttribute("aria-label", /^\$[\d,.]+\/mo$/);

  await ask.getByLabel("Your question").fill("Can I afford $1,000,000?");
  await ask.getByLabel("Your question").press("Enter");
  await expect(ask.locator(".ask-turn")).toHaveCount(2);
  await expect(ask.locator(".ask-turn.latest .ask-head")).toHaveText("Not right now");
  await expect(ask.locator(".ask-collapsed")).toHaveCount(1);

  const next = ask.locator(".chips .chip").first();
  const followUp = (await next.textContent())!;
  await next.click();
  await expect(ask.locator(".ask-turn")).toHaveCount(3);
  await expect(ask.locator(".ask-turn.latest .ask-q")).toHaveText(followUp);
  await expect(ask.locator(".ask-turn.latest .ask-a p").first()).not.toBeEmpty();

  await ask.getByLabel("Your question").press("ArrowUp");
  await expect(ask.getByLabel("Your question")).toHaveValue(followUp);

  await ask.locator(".ask-turn.latest").getByText("How this was worked out").click();
  await expect(ask.locator(".ask-turn.latest").getByText("no AI was used")).toBeVisible();
  await ask.getByRole("button", { name: "New conversation" }).click();
  await expect(ask.locator(".ask-turn")).toHaveCount(0);
});

test("Ask points to examples when it can't help", async ({ page }) => {
  await page.goto("/?demo=diego");
  const ask = page.locator(".ask");
  await ask.getByLabel("Your question").fill("what's the weather tomorrow");
  await ask.getByLabel("Your question").press("Enter");
  await expect(ask.locator(".ask-turn.latest .ask-a p").first()).toContainText("I can answer questions");
  await expect(ask.locator(".chips .chip").first()).toBeVisible();
});

test("a recurring charge can be ignored and restored from its menu", async ({ page }) => {
  await page.goto("/?demo=maya&tab=recurring");
  const first = page.getByRole("button", { name: /^Options for / }).first();
  const name = (await first.getAttribute("aria-label"))!.replace("Options for ", "");
  await first.click();
  await page.getByRole("menuitem", { name: "Not a recurring charge" }).click();
  await page.getByRole("tab", { name: /Ignored/ }).click();
  await expect(page.getByRole("button", { name: `Options for ${name}` })).toBeVisible();
  await page.getByRole("button", { name: `Options for ${name}` }).click();
  await page.getByRole("menuitem", { name: "Count it again" }).click();
  await expect(page.getByRole("tab", { name: /Ignored/ })).toHaveCount(0);
});

test("Paycheck shows a paycheck and recalculates from settings", async ({ page }) => {
  await page.goto("/?demo=maya&tab=smoothing");
  await expect(page.getByText("Your next paycheck")).toBeVisible();
  await page.getByRole("button", { name: "Paycheck settings" }).click();
  await expect(page.getByRole("dialog", { name: "Paycheck settings" })).toBeVisible();
  await page.getByLabel(/Starting buffer a year ago/).fill("20000");
  await page.getByRole("button", { name: "Recalculate" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Your next paycheck")).toBeVisible();
});

test("CSV import works end to end", async ({ page, request }) => {
  const csv = await (await request.get("/api/sample.csv")).text();
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name: "bank.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.getByText("Net worth").first()).toBeVisible();
});

test("⌘K palette opens, finds an account and hands a question to Ask", async ({ page }) => {
  await page.goto("/?demo=maya");
  await expect(page.getByText("Net worth").first()).toBeVisible();
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByPlaceholder(/Ask a question/)).toBeVisible();
  await dialog.getByPlaceholder(/Ask a question/).fill("What am I paying for subscriptions?");
  await dialog.getByRole("option", { name: /Ask Plainsight/ }).click();
  await expect(page.locator(".ask-turn.latest .ask-head")).toBeVisible();
  await page.keyboard.press("Control+k");
  await page.getByRole("dialog").getByPlaceholder(/Ask a question/).fill("Fidelity");
  await page.getByRole("dialog").getByRole("option", { name: /SEP IRA/ }).click();
  await expect(page.getByRole("dialog").getByText("Recent transactions")).toBeVisible();
});

test("create an account with a passkey, sign out and back in", async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByPlaceholder("First name").fill("Ana");
  await page.getByRole("button", { name: "Create account with a passkey" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Welcome, Ana.");
  await expect(page.getByRole("button", { name: /Link my first bank/ })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Sign in with a passkey" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Welcome, Ana.");
  await page.getByRole("button", { name: "Look around a demo first" }).click();
  await expect(page.getByText("Net worth").first()).toBeVisible();
});

test("demo overview shows the 30-day forecast, goals and editable transactions prompt", async ({ page }) => {
  await page.goto("/?demo=diego");
  await expect(page.getByText("The next two weeks", { exact: true })).toBeVisible();
  await expect(page.getByText(/Next money in:/)).toBeVisible();
  await page.getByRole("navigation", { name: "Sections" }).first().getByRole("button", { name: /^Transactions/ }).click();
  await page.getByPlaceholder("Search merchants").fill("spotify");
  await page.getByRole("button", { name: /Open transaction details for Spotify/ }).first().click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("link", { name: /Manage plan/ }).first()).toHaveAttribute("href", /spotify\.com/);
  await expect(sheet.getByText("spotify.com", { exact: true })).toBeVisible();
  await sheet.getByRole("button", { name: "Rename or re-file" }).click();
  await expect(page.getByRole("dialog")).toContainText("Create a free account to rename");
});

test("transaction rows open from the keyboard", async ({ page }) => {
  await page.goto("/?demo=maya&tab=activity");
  const row = page.getByRole("button", { name: /Open transaction details for Trader Joe/ }).first();
  await row.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Trader Joe's");
  await expect(dialog).toContainText("Blue Cash Preferred •• 8821");
});

test("recurring rows open their evidence and management details", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?demo=maya&tab=recurring");
  await page.getByRole("tab", { name: /Subscriptions/ }).click();
  await page.getByRole("button", { name: /Open details for Netflix/ }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText("Why Plainsight counts it");
  await expect(sheet).toContainText(/Seen \d+ times/);
  await expect(sheet).toContainText("Price rise");
  await expect(sheet).toContainText("Recent charges");
  const manage = sheet.getByRole("link", { name: /Cancel or change plan/ });
  await expect(manage).toBeVisible();
  expect(await sheet.evaluate((el) => el.getBoundingClientRect().width)).toBe(390);
  expect((await manage.boundingBox())!.y).toBeLessThan(844);
});

test("recurring subscriptions link straight to their manage page", async ({ page }) => {
  await page.goto("/?demo=maya&tab=recurring");
  await page.getByRole("tab", { name: /Subscriptions/ }).click();
  await expect(page.getByRole("link", { name: /at Spotify/ })).toHaveAttribute("href", "https://www.spotify.com/account/subscription/");
});

test("overview spending bars, upcoming bills and quick goal caps work interactively", async ({ page }) => {
  await page.goto("/?demo=maya");
  // Quick 1-click goal suggestion creates a tracked goal on Overview
  const quickCap = page.getByText("Quick caps from your spending").locator("..").getByRole("button").first();
  await expect(quickCap).toBeVisible();
  await quickCap.click();
  await expect(page.getByText("This month, against the caps you set.")).toBeVisible();

  // Clicking a spending category bar jumps straight to Transactions filtered to that category
  const foodBar = page.getByRole("button", { name: /Food & drink/ }).first();
  await foodBar.click();
  await expect(page.getByRole("heading", { name: "Transactions" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Clear filters" })).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByRole("button", { name: "Clear filters" })).toHaveCount(0);

  // Clicking an upcoming bill on Home opens its Recurring detail sheet directly
  await nav(page, "Overview").click();
  const ribbon = page.getByRole("region", { name: "The next two weeks" });
  await ribbon.getByRole("button", { name: /Riverside/ }).first().click();
  await expect(page.getByRole("dialog")).toContainText("Why Plainsight counts it");
});

test("mobile users can open global search and reach Privacy & data from Settings", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?demo=maya");
  await page.getByRole("button", { name: "Search or ask" }).click();
  await expect(page.getByPlaceholder(/Ask a question, find an account/)).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: /^Settings/ }).click();
  await page.getByRole("button", { name: /Open Privacy & data/ }).click();
  await expect(page.getByRole("heading", { name: "Privacy & data" })).toBeVisible();
});

test("sidebar institution jump and AskDemo interactive dots work", async ({ page }) => {
  await page.goto("/");
  const dots = page.getByRole("group", { name: "Example questions" }).getByRole("button");
  await expect(dots).toHaveCount(3);
  await dots.nth(2).click();
  await expect(dots.nth(2)).toHaveAttribute("aria-pressed", "true");

  await page.goto("/?demo=maya");
  await page.locator("aside").getByRole("button", { name: /Chase/ }).click();
  await expect(page.getByRole("heading", { name: "Accounts" })).toBeVisible();
  await expect(page.getByRole("radio", { name: "By institution" })).toHaveAttribute("data-state", "on");
});

test("monthly brief shows dollar allocation, month switching and silent leaks", async ({ page }) => {
  await page.goto("/?demo=maya&tab=review");
  await expect(page.getByRole("heading", { name: "Monthly brief" })).toBeVisible();
  await expect(page.getByText("Where every dollar went")).toBeVisible();
  await expect(page.getByText("Money slipping through the cracks")).toBeVisible();
  await expect(page.getByText(/Netflix price rise/)).toBeVisible();

  const monthButtons = page.getByRole("group", { name: "Select month" }).getByRole("button");
  expect(await monthButtons.count()).toBeGreaterThanOrEqual(3);
  await monthButtons.nth(1).click();
  await expect(monthButtons.nth(1)).toHaveAttribute("aria-pressed", "true");

  // Clicking a silent leak jumps straight to its Recurring sheet
  await page.getByRole("button", { name: /Netflix price rise/ }).click();
  await expect(page.getByRole("dialog")).toContainText("Price rise");
});

test("overview ranks next best money moves with annual impact", async ({ page }) => {
  await page.goto("/?demo=maya");
  const panel = page.getByLabel("Next best money moves");
  await expect(panel).toContainText("Your next best money moves");
  await expect(panel).toContainText("Put idle checking cash to work");
  await expect(panel).toContainText("Potential yearly impact");
  await panel.getByRole("button", { name: /Put idle checking cash to work/ }).click();
  await expect(page.getByRole("heading", { name: "Planner & scenarios" })).toBeVisible();
});

test("overview before-you-buy simulator updates live and hands off to Ask", async ({ page }) => {
  await page.goto("/?demo=maya");
  const sim = page.getByLabel("Before you buy simulator");
  await expect(sim).toBeVisible();
  await sim.getByRole("button", { name: /New phone/ }).click();
  await expect(sim.getByLabel("Purchase amount to test")).toHaveValue("1200");
  await expect(sim).toContainText("Free after");
  await sim.getByRole("button", { name: /Get full Ask breakdown/ }).click();
  await expect(page.getByLabel("Ask about your money")).toContainText("$1,200");
});

test("recurring bill calendar and subscription what-if savings simulator work", async ({ page }) => {
  await page.goto("/?demo=maya&tab=recurring");
  await expect(page.getByLabel("Next 30 days bill calendar")).toBeVisible();
  await page.getByRole("tab", { name: /Subscriptions/ }).click();
  await page.getByRole("checkbox", { name: /Simulate cancelling Netflix/ }).click();
  await page.getByRole("checkbox", { name: /Simulate cancelling Spotify/ }).click();
  await expect(page.getByText(/What-if savings · 2 subscriptions/)).toBeVisible();
  await expect(page.getByText(/\$360/)).toBeVisible();
});

test("transactions quick filter chips, live summary strip and CSV export work", async ({ page }) => {
  await page.goto("/?demo=maya&tab=activity");
  await page.getByRole("group", { name: "Quick transaction filters" }).getByRole("button", { name: "$100+" }).click();
  await expect(page.getByText("Total spent")).toBeVisible();
  await expect(page.getByText("Avg. charge")).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export CSV" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^plainsight-transactions-\d{4}-\d{2}-\d{2}\.csv$/);
});

test("planner shows idle cash radar, debt payoff simulator and 24-month life sandbox", async ({ page }) => {
  await page.goto("/?demo=maya&tab=planner");
  await expect(page.getByRole("heading", { name: "Planner & scenarios" })).toBeVisible();
  await expect(page.getByLabel("Idle cash radar")).toContainText("Cash sitting idle in checking");
  await expect(page.getByText("Debt payoff simulator")).toBeVisible();
  await expect(page.getByText("Blue Cash Preferred")).toBeVisible();

  await page.getByRole("tab", { name: /Life decision sandbox/ }).click();
  await expect(page.getByText("24-month net worth projection")).toBeVisible();
  await page.getByRole("button", { name: /3-month sabbatical/ }).click();
  await expect(page.getByText(/vs\. current path/)).toBeVisible();
});

test("privacy-safe share card hides amounts by default and downloads PNG", async ({ page }) => {
  await page.goto("/?demo=maya&tab=review");
  await page.getByRole("button", { name: /Share card/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Shareable money snapshot");
  await expect(dialog.getByRole("button", { name: "Amounts hidden" })).toHaveAttribute("aria-pressed", "true");
  await expect(dialog.getByLabel("Share card preview")).toContainText("Privacy-safe");

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: /Download 2× PNG/ }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^plainsight-brief-\d{4}-\d{2}-private\.png$/);
});

test("app supports in-app Chinese language toggle and opt-in FX reference view", async ({ page }) => {
  await page.goto("/?demo=maya&tab=accounts");
  await expect(page.getByRole("button", { name: "CNY" })).toHaveCount(0);  // hidden for a one-currency English user
  await page.locator("aside").getByRole("button", { name: "切换到中文" }).click();
  await page.getByRole("button", { name: "CNY" }).click();
  await expect(page.getByText(/CNY/).first()).toBeVisible();
  await expect(page.locator("aside")).toContainText("决策沙盘");
  await page.locator("aside").getByRole("button", { name: /^总览/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: /好。$/ })).toBeVisible();
  await expect(page.getByText("问问 Plainsight")).toBeVisible();
});


test("the landing page sells Plainsight without naming competitors", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Built to look after your money/ })).toBeVisible();
  await expect(page.locator("main")).not.toContainText(/ask ChatGPT|Grok|Perplexity|OpenAI/);
});

test("Ask is private by default and Settings can turn it off", async ({ page }) => {
  await page.goto("/?demo=maya");
  await expect(page.locator(".ask").getByText("Private", { exact: true })).toBeVisible();
  await page.goto("/?demo=maya&tab=settings");
  const toggle = page.getByRole("switch");
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
});

test("the home brief keeps a three-month cushion before calling money free to spend", async ({ page }) => {
  await page.goto("/?demo=maya");
  await expect(page.getByText(/free to spend, after/)).toBeVisible();
  await expect(page.getByText(/three.month cushion of/)).toBeVisible();
  await expect(page.getByText(/a month more than you earned/).first()).toBeVisible();
});

test("the Chinese home is Chinese all the way down", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("plainsight.lang", "zh"));
  await page.goto("/?demo=maya");
  await expect(page.getByText("可以放心花")).toBeVisible();
  await expect(page.getByText("需要你留意")).toBeVisible();
  await expect(page.getByText("买之前算一算")).toBeVisible();
  await expect(page.getByText("餐饮").first()).toBeVisible();
  await expect(page.locator("main")).not.toContainText(/Needs your attention|Before you buy|Spending in|Quick caps/);
});
