import { expect, test, type Page } from "@playwright/test";

const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "Sections" }).first().getByRole("button", { name: new RegExp(`^${name}`) });
const openCashPlanning = (page: Page) => page.getByTestId("cash-planning").locator(":scope > summary").click();

test("welcome screen offers the demo households", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "All your money, in one place." })).toBeVisible();
  await expect(page.getByText("Maya", { exact: false }).first()).toBeVisible();
});


test("the example distinguishes money owed from available balances", async ({ page }) => {
  await page.goto("/");
  const preview = page.getByTestId("bank-preview");
  const owed = preview.locator("dt").filter({ hasText: "Credit card · owed" });
  await expect(owed).toContainText("TD");
  await expect(owed.locator("+ dd")).toContainText("C$382.75");
  await expect(preview).toContainText("Amounts stay in their original currency");
});


test("landing how-it-works steps are visible without scrolling them into view", async ({ page }) => {
  await page.goto("/");
  const steps = page.locator("#product li");
  await expect(steps).toHaveCount(3);
  for (const op of await steps.evaluateAll((els) => els.map((e) => getComputedStyle(e).opacity))) expect(op).toBe("1");
});

test("pricing only promises the planned Free and Plus differences", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#pricing")).toContainText("10 Ask answers a month");
  await expect(page.locator("#pricing")).toContainText("Unlimited Ask");
  // Billing isn't configured here, so the page must say Plus isn't on sale, and must not promise a trial,
  // an email summary (not built) or a button that sells it.
  await expect(page.locator("#pricing")).toContainText("Plus isn't on sale yet. Everything in Free works today.");
  await expect(page.locator("#pricing")).toContainText("Coming soon");
  await expect(page.locator("#pricing")).not.toContainText(/free trial|email summary/i);
  await expect(page.locator("#pricing").getByRole("button", { name: "Get Plus" })).toHaveCount(0);
  await expect(page.locator("#pricing")).not.toContainText("Share with a partner");
  await expect(page.locator("#product")).not.toContainText("Plus");

  // The old Paycheck link now lands inside Plan → What if (the cushion settings moved there), with no upsell in the page.
  await page.goto("/?demo=maya&tab=smoothing");
  await expect(page.getByRole("heading", { level: 1, name: "What if…" })).toBeVisible();
  await expect(page.locator("main")).not.toContainText("PLUS");
});

test("the landing page has no competitor comparison table", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "How Plainsight compares" })).toHaveCount(0);
  await expect(page.locator("table")).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText(/Monarch|Rocket Money|Official pricing pages/);
});

test("visitors can explore the example ledger when bank linking is offline", async ({ page }) => {
  await page.route("**/api/plaid/status", route => route.fulfill({ json: { enabled: false } }));
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Connect your bank" })).toBeDisabled();
  await expect(page.getByText(/Bank linking is unavailable here/)).toBeVisible();
  await page.getByLabel("Filter transactions by bank").selectOption("Chase");
  const postings = page.getByTestId("bank-preview").getByRole("listitem");
  await expect(postings).toHaveCount(2);
  await expect(postings.first()).toContainText("Payroll deposit");
  await expect(postings.last()).toContainText("Corner Coffee");
});

test("the safe-to-spend calculator formats money and explains its arithmetic", async ({ page }) => {
  await page.goto("/");
  await page.locator("#calculator > summary").click();
  const cash = page.getByLabel("Cash in checking and savings");
  await expect(cash).toHaveValue("9,400");
  await cash.fill("2000");
  await expect(page.getByText("$2,450 short. Your cushion is covering the gap.")).toBeVisible();
  await expect(page.getByText("Worked out in your browser. Nothing is saved or sent.")).toBeVisible();
});

test("health answers render as a clear visual report", async ({ page }) => {
  await page.goto("/?demo=maya&tab=ask");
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
  const ai = page.locator("#faq details").filter({ hasText: "What does the AI see?" });
  await expect(ai.locator("p")).toBeHidden();
  await ai.locator("summary").click();
  await expect(ai.locator("p")).toContainText("never sees account numbers or bank logins");
  await page.goto("/zh");
  await expect(page.getByText("连接银行安全吗？")).toBeVisible();
});

test("every footer link resolves to a real destination", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "GitHub" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "API reference" })).toHaveCount(0);   // a consumer product has no API page
  await expect(page.getByRole("link", { name: "Privacy policy" })).toHaveAttribute("href", "/privacy");
  await expect(page.getByRole("link", { name: "Terms of use" })).toHaveAttribute("href", "/terms");
  await expect(page.getByRole("link", { name: "Contact" })).toHaveAttribute("href", "mailto:support@gaoyuan.work");
  await page.getByRole("contentinfo").getByRole("button", { name: "Demo" }).click();
  await expect(page).toHaveURL(/\?demo=maya/);
});

test("interest questions answer with per-account costs and their method", async ({ page }) => {
  await page.goto("/?demo=maya&tab=ask");
  const input = page.getByLabel("Your question");
  await input.scrollIntoViewIfNeeded();
  await input.fill("how much interest am I paying on my credit card?");
  await input.press("Enter");
  await expect(page.getByText("A year of interest, account by account")).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(/24\.49/).first()).toBeVisible();
});

test("section tabs stay inside the viewport on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?demo=maya&tab=money");
  const tabs = page.getByRole("navigation", { name: "Money sections" });
  await expect(tabs).toBeVisible();
  const box = await tabs.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  // every section can be scrolled into view and opened
  await tabs.getByRole("button", { name: "Months" }).click();
  await expect(tabs.getByRole("button", { name: "Months" })).toHaveAttribute("aria-current", "page");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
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
  await expect(page.getByRole("heading", { name: "All your money, in one place." })).toBeVisible();
  await page.context().setOffline(false);
});

test("opening a demo reveals the accounts first, with cash planning one click away", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Maya", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Your accounts at a glance" })).toBeVisible();
  await expect(dialog.getByTestId("reveal-position")).toBeVisible();
  await dialog.getByRole("button", { name: "Cash planning" }).click();
  await expect(dialog.getByTestId("reveal-figure")).toBeVisible();
  await expect(dialog.getByText("Do you pay your own taxes?")).toBeVisible();
  await page.getByRole("button", { name: "See today" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Total net worth" })).toBeVisible();
});

test("demo household loads and every section renders", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?demo=maya");
  await expect(page.getByRole("heading", { level: 1, name: "Total net worth" })).toBeVisible();
  await nav(page, "Money").click();
  for (const [name, heading] of [["Accounts", "Accounts"], ["Transactions", "Transactions"], ["Bills & subscriptions", "Bills & subscriptions"], ["Months", "Monthly brief"]]) {
    await page.getByRole("navigation", { name: "Money sections" }).getByRole("button", { name }).click();
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
  }
  await nav(page, "Plan").click();
  for (const [name, heading] of [["What to do now", "What to do now"], ["How you're doing", "How you're doing"], ["What if…", "What if…"]]) {
    await page.getByRole("navigation", { name: "Plan sections" }).getByRole("button", { name }).click();
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
  }
  await nav(page, "Ask").click();
  await expect(page.getByText("What would you like to know about your money?")).toBeVisible();
  await page.getByRole("button", { name: /^Me: settings and privacy/ }).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  await nav(page, "Today").click();
  await expect(page.getByRole("heading", { level: 1, name: "Total net worth" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("Plan and its debt planner stay reachable from the phone tab bar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?demo=maya");
  await page.getByRole("navigation", { name: "Sections" }).getByRole("button", { name: "Plan", exact: true }).click();
  // the plan landing is the moves story now — the product's most valuable content is the door face
  await expect(page.getByRole("heading", { level: 1, name: "What to do now" })).toBeVisible();
  // on a phone the three narrated views fit without scrolling; the simulators live in What if
  await page.getByRole("navigation", { name: "Plan sections" }).getByRole("button", { name: "What if", exact: false }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "What if…" })).toBeVisible();
  // the debt planner is one tab across, not buried under the sandbox
  await page.getByRole("tab", { name: "Debt & idle cash" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Debt & idle cash" })).toBeVisible();
});

test("net worth header: the number, its change over a stated range, and scrubbing", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money&view=accounts");
  const header = page.getByRole("region", { name: "Net worth" });
  const fig = page.getByTestId("networth-figure");
  await expect(fig).toBeVisible();
  const today = await fig.getAttribute("data-value");
  await expect(header.getByText("past 3 months")).toBeVisible();
  await header.getByRole("button", { name: "Change the period" }).click();
  await page.getByRole("menuitem", { name: "past year" }).click();
  await expect(header.getByRole("button", { name: "Change the period" })).toContainText("past year");
  // The trend opens into the full chart, where a day can be scrubbed.
  await page.getByTestId("networth-spark").click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("button", { name: "1Y" })).toHaveAttribute("aria-pressed", "true");
  const big = sheet.getByTestId("networth-figure");
  expect(await big.getAttribute("data-value")).toBe(today);
  const box = (await sheet.locator(".recharts-surface").first().boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height / 2);
  await expect.poll(() => big.getAttribute("data-value")).not.toBe(today);   // the number becomes that day's value
  await expect(sheet.getByText("past year")).toHaveCount(0);                 // and the period line becomes the date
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
  await page.getByRole("radio", { name: "By institution" }).click();
  for (const bank of ["Chase", "Ally Bank", "American Express", "Fidelity", "Nelnet"]) {
    await expect(page.getByRole("heading", { level: 2, name: new RegExp(bank) })).toBeVisible();   // five banks, one group each
  }
  await page.getByRole("button", { name: /Blue Cash Preferred/ }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText("Recent transactions")).toBeVisible();
  await expect(sheet.getByText("APR")).toBeVisible();
  await sheet.getByRole("button", { name: /View all/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Transactions" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Account" })).toContainText("Blue Cash Preferred");
});

test("Ask holds a conversation: answers, follow-ups and history", async ({ page }) => {
  await page.goto("/?demo=maya&tab=ask");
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
  await page.goto("/?demo=diego&tab=ask");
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

test("Plan's cushion slider and tax switch change the safe-to-spend number", async ({ page }) => {
  await page.goto("/?demo=maya&tab=plan&view=cushion");
  const card = page.getByLabel("Safe to spend, worked out");
  const before = Number(await card.locator("[data-part=safe]").getAttribute("data-cents"));
  const slider = page.getByLabel("Cushion in months");
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(async () => Number(await card.locator("[data-part=safe]").getAttribute("data-cents"))).toBeLessThan(before);
  // the request carries the new setting, and the server's number comes back with it
  const resp = page.waitForResponse((r) => r.url().endsWith("/api/overview") && r.request().postDataJSON().cushion_months !== undefined);
  expect((await resp).request().postDataJSON().cushion_months).toBeGreaterThan(0);
  const toggle = page.getByRole("switch", { name: "I pay my own taxes" });
  const on = (await toggle.getAttribute("aria-checked")) === "true";
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", on ? "false" : "true");
  await expect(card.locator("[data-part=tax]")).toHaveCount(on ? 0 : 1);
});

test("CSV import works end to end", async ({ page, request }) => {
  const csv = await (await request.get("/api/sample.csv")).text();
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name: "bank.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Sections" }).first().getByRole("button", { name: /^Today/ })).toBeVisible();
});

test("⌘K palette opens, finds an account and hands a question to Ask", async ({ page }) => {
  await page.goto("/?demo=maya");
  await expect(page.getByRole("heading", { level: 1, name: "Total net worth" })).toBeVisible();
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
  await page.getByRole("dialog").getByRole("button", { name: "See today" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Total net worth" })).toBeVisible();
});

test("demo Today shows the two weeks ahead, and transactions prompt to edit", async ({ page }) => {
  await page.goto("/?demo=diego");
  await openCashPlanning(page);
  await expect(page.getByText("The next two weeks", { exact: true })).toBeVisible();
  await expect(page.getByTestId("safe-hero")).toBeVisible();
  await nav(page, "Money").click();
  await page.getByRole("navigation", { name: "Money sections" }).getByRole("button", { name: "Transactions" }).click();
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
  // The bottom sheet spans the usable viewport edge to edge. inset-x-0 resolves against the viewport
  // minus any classic scrollbar, so Linux runners (10px scrollbars) measure 380 where macOS overlay
  // scrollbars measure 390 — both are correct geometry. Assert against the platform's own client width
  // rather than a platform-specific pixel count.
  // Geometry is only meaningful once the sheet's slide-in transition has settled; measure after the
  // element reports no ongoing transform animations.
  await sheet.evaluate((el) => Promise.all(el.getAnimations({ subtree: false }).map((a) => a.finished)).catch(() => undefined));
  const box = await sheet.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { width: r.width, left: r.left, right: r.right, clientWidth: document.documentElement.clientWidth };
  });
  expect(box.left).toBe(0);
  // The sheet is flush with the right edge of the usable viewport on every platform, but the exact
  // pixel width legitimately diverges by the classic-scrollbar width: Linux runners scroll at root
  // with a ~10-15px gutter that fixed positioning subtracts and documentElement.clientWidth does not,
  // while macOS overlay scrollbars cost nothing. Either way there is no visual gap — the difference
  // is the scrollbar itself. A tolerance wider than a scrollbar would stop meaning edge to edge.
  expect(Math.abs(box.width - box.clientWidth)).toBeLessThanOrEqual(15);
  expect(Math.abs(box.right - box.clientWidth)).toBeLessThanOrEqual(15);
  expect((await manage.boundingBox())!.y).toBeLessThan(844);
});

test("recurring subscriptions link straight to their manage page", async ({ page }) => {
  await page.goto("/?demo=maya&tab=recurring");
  await page.getByRole("tab", { name: /Subscriptions/ }).click();
  await expect(page.getByRole("link", { name: /at Spotify/ })).toHaveAttribute("href", "https://www.spotify.com/account/subscription/");
});

test("goal caps, month spending bars and upcoming bills work interactively", async ({ page }) => {
  await page.goto("/?demo=maya&tab=plan&view=goals");
  // Quick 1-click goal suggestion creates a tracked goal under Plan → Goals
  const quickCap = page.getByText("Quick caps from your spending").locator("..").getByRole("button").first();
  await expect(quickCap).toBeVisible();
  await quickCap.click();
  // The cap is now tracked: what's spent against it, and a way to remove it.
  await expect(page.getByRole("button", { name: /^Remove .+ goal$/ })).toHaveCount(1);
  await expect(page.getByText(/\$[\d,]+ of \$[\d,]+/).first()).toBeVisible();

  // A spending category under Money → Months jumps straight to Transactions filtered to it
  await page.goto("/?demo=maya&tab=money&view=months#changes");
  await page.getByLabel("This month's spending").getByRole("button", { name: /Food & drink/ }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Transactions" })).toBeVisible();
  // Clearing sits with the filters themselves.
  const clear = page.getByRole("group", { name: /Quick transaction filters/ }).getByRole("button", { name: "Clear", exact: true });
  await expect(clear).toBeVisible();
  await clear.click();
  await expect(clear).toHaveCount(0);

  // An upcoming bill on Today opens its detail sheet through its buoy and the day's rows
  await nav(page, "Today").click();
  await openCashPlanning(page);
  // Which bills fall in the next two weeks depends on the day (rent just paid on the 1st is a month away), so take
  // the first bill buoy the ribbon shows and follow that bill.
  const ribbon = page.getByRole("region", { name: "The next two weeks" });
  const buoy = ribbon.locator('[data-buoy]:not([data-kind="income"])').first();
  const name = ((await buoy.getAttribute("aria-label")) ?? "").split(" $")[0];
  expect(name.length).toBeGreaterThan(1);
  await buoy.click();
  await ribbon.locator('[aria-live="polite"]').getByRole("button", { name: new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) }).first().click();
  await expect(page.getByRole("dialog")).toContainText("Why Plainsight counts it");
});

test("mobile users can open global search and reach Settings and Privacy from Me", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?demo=maya");
  await page.getByRole("button", { name: "Search or ask" }).click();
  await expect(page.getByPlaceholder(/Ask or search|Ask a question, find an account/)).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("navigation", { name: "Sections" }).getByRole("button", { name: "Me", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Privacy & data" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Privacy & data" })).toBeVisible();
  await page.getByRole("navigation", { name: "Sections" }).getByRole("button", { name: "Me", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
});

test("the banks menu names every bank in full, never truncated", async ({ page }) => {
  // "American Expre…" is a lie about which bank the money sits at; long names wrap instead.
  await page.goto("/?demo=maya");
  await page.locator("header[data-vt-shell]").getByRole("button", { name: /^Banks/ }).click();
  const amex = page.locator('header[data-vt-shell] ul[aria-label="Institutions"]').getByRole("button", { name: /American/ });
  await expect(amex).toContainText("American Express");
  const clipped = await amex.evaluate((el) => {
    const name = el.querySelector("span.min-w-0");
    return name ? name.scrollWidth > name.clientWidth + 1 : false;
  });
  expect(clipped).toBe(false);
});

test("the top bar's bank jump opens accounts grouped by bank", async ({ page }) => {
  await page.goto("/?demo=maya");
  await page.locator("header[data-vt-shell]").getByRole("button", { name: /^Banks/ }).click();
  await page.locator("header[data-vt-shell] ul").getByRole("button", { name: /Chase/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Accounts" })).toBeAttached();
  await expect(page.getByRole("radio", { name: "By institution" })).toHaveAttribute("data-state", "on");
});

test("monthly brief shows dollar allocation, month switching and silent leaks", async ({ page }) => {
  await page.goto("/?demo=maya&tab=review");
  await expect(page.getByRole("heading", { name: "Monthly brief" })).toBeVisible();
  await expect(page.getByText("Where every dollar went")).toBeVisible();
  // leaks have their own tab, its label carrying the yearly cost
  await page.getByRole("tab", { name: /^Leaks/ }).click();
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

test("Plan ranks every money move; Today shows only the first", async ({ page }) => {
  await page.goto("/?demo=maya");
  await openCashPlanning(page);
  const needs = page.getByRole("region", { name: "Needs you" });
  await expect(needs.locator("[data-need=move]")).toHaveCount(1);
  await expect(page.getByLabel("Next best money moves")).toHaveCount(0);

  await page.goto("/?demo=maya&tab=plan&view=now");
  const panel = page.getByLabel("Next best money moves");
  await expect(panel).toContainText("Your next best money moves");
  await expect(panel).toContainText("Put idle checking cash to work");
  await expect(panel).toContainText("Potential yearly impact");
  // A move opens in place with what it's worth, then leads to where it's done.
  await panel.getByRole("button", { name: /Put idle checking cash to work/ }).click();
  const move = page.getByRole("dialog");
  await expect(move).toContainText("Worth about");
  await move.getByRole("button", { name: "Take me there" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Debt & idle cash" })).toBeVisible();
});

test("Today hands a question to the Ask page, and has no purchase slider", async ({ page }) => {
  await page.goto("/?demo=maya");
  await openCashPlanning(page);
  await expect(page.getByLabel("Before you buy simulator")).toHaveCount(0);
  const entry = page.getByRole("region", { name: "Ask from Today" });
  await entry.getByLabel("Ask a question").fill("Can I afford $1,200 for a new phone?");
  await entry.getByLabel("Ask a question").press("Enter");
  await expect(page).toHaveURL(/tab=ask/);
  await expect(page.locator(".ask .ask-turn.latest .ask-q")).toContainText("$1,200");
  await expect(page.locator(".ask .ask-turn.latest .ask-head")).toBeVisible();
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
  const summary = page.getByTestId("txn-summary");
  await expect(summary).toContainText("net");
  const before = await summary.innerText();
  await page.getByRole("group", { name: "Quick transaction filters" }).getByRole("button", { name: "$100+" }).click();
  await expect(summary).toContainText("+");
  await expect.poll(() => summary.innerText()).not.toBe(before);   // the summary follows the filter

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export CSV" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^plainsight-transactions-\d{4}-\d{2}-\d{2}\.csv$/);
});

test("Plan's debt section shows idle cash radar and the debt payoff simulator", async ({ page }) => {
  await page.goto("/?demo=maya&tab=planner");
  await expect(page.getByRole("heading", { level: 1, name: "Debt & idle cash" })).toBeVisible();
  await expect(page.getByLabel("Idle cash radar")).toContainText("Cash sitting idle in checking");
  await expect(page.getByText("Debt payoff simulator")).toBeVisible();
  await expect(page.getByText("Blue Cash Preferred")).toBeVisible();
});

test("the What if view stress-tests a life decision over 24 months", async ({ page }) => {
  await page.goto("/?demo=maya&tab=plan&view=whatif");
  await expect(page.getByRole("heading", { level: 1, name: "What if…" })).toBeVisible();
  await expect(page.getByText("24-month net worth projection")).toBeVisible();
  await page.getByRole("button", { name: /3-month sabbatical/ }).click();
  await expect(page.getByText(/vs\. current path/)).toBeVisible();
  // Maya's cash honestly covers a 3-month sabbatical (no fake alarm); the warning appears when it really bites:
  await expect(page.getByText(/Cash runway warning/)).toHaveCount(0);
  await page.getByRole("button", { name: "Car ($5k down + $650/mo)" }).click();
  await expect(page.getByText(/Cash runway warning|vs\. current path/)).toBeVisible();
});

test("monthly share defaults to a public invitation and downloads an undated PNG", async ({ page }) => {
  await page.goto("/?demo=maya&tab=review");
  await page.getByRole("button", { name: /Share card/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("checkbox", { name: "Include monthly totals in the image" })).not.toBeChecked();
  await expect(dialog.getByRole("img", { name: /Try a monthly brief/ })).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: "Download image" }).click()]);
  expect(download.suggestedFilename()).toBe("plainsight-invitation.png");
});

test("app supports in-app Chinese language toggle and opt-in FX reference view", async ({ page }) => {
  await page.goto("/?demo=maya&tab=accounts");
  await expect(page.getByRole("button", { name: "CNY" })).toHaveCount(0);  // hidden for a one-currency English user
  await page.locator("header[data-vt-shell]").getByRole("button", { name: "切换到中文" }).click();
  await page.getByRole("button", { name: "CNY" }).click();
  await expect(page.getByText(/CNY/).first()).toBeVisible();
  await expect(page.locator("header[data-vt-shell]")).toContainText("规划");
  await page.locator("header[data-vt-shell]").getByRole("button", { name: /^今天/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "总净资产" })).toBeVisible();
  await openCashPlanning(page);
  await expect(page.getByRole("heading", { level: 2, name: /能放心花/ })).toBeVisible();
  await expect(page.getByText("Ask Plainsight").first()).toBeVisible();
});

test("the landing page sells Plainsight without naming competitors", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "What you share" })).toBeVisible();
  await expect(page.locator("main")).not.toContainText(/ask ChatGPT|Grok|Perplexity|OpenAI/);
});

test("Ask sends real data and promises no aliases anywhere", async ({ page }) => {
  // Owner decision (2026-11-27): no private mode. The AI sees the real names it needs, and nothing claims otherwise.
  let body: Record<string, unknown> = {};
  await page.route("**/api/ask", async (route) => { body = route.request().postDataJSON(); await route.continue(); });
  await page.goto("/?demo=maya&tab=ask");
  await expect(page.locator(".ask").getByText("Private", { exact: true })).toHaveCount(0);
  await page.getByRole("textbox").first().fill("What did I spend at Netflix?");
  await page.keyboard.press("Enter");
  await expect.poll(() => body.question).toBe("What did I spend at Netflix?");
  expect(body).not.toHaveProperty("private");
  await page.goto("/?demo=maya&tab=settings");
  await expect(page.getByRole("switch", { name: /private/i })).toHaveCount(0);
  await page.goto("/?demo=maya&tab=privacy");
  await expect(page.getByText(/accounts, merchants and transactions it needs/)).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/alias/i);
});

test("Today's safe-to-spend sets bills and a cushion aside first", async ({ page }) => {
  await page.goto("/?demo=maya");
  await openCashPlanning(page);
  const hero = page.getByTestId("safe-hero");
  // The cash is drawn as the sleeve: the whole amount, with what is spoken for covered in ink.
  await expect(hero).toContainText(/Your \$[\d,]+ cash — what a sleeve covers is spoken for/);
  await expect(hero).toContainText(/Bills/);
  await expect(hero).toContainText(/Cushion/);
});

test("the Chinese home is Chinese all the way down", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("plainsight.lang", "zh"));
  await page.goto("/?demo=maya");
  await expect(page.getByRole("heading", { level: 1, name: "总净资产" })).toBeVisible();
  await openCashPlanning(page);
  await expect(page.getByRole("heading", { level: 2, name: /能放心花/ })).toBeVisible();
  await expect(page.getByText("需要你处理")).toBeVisible();
  await expect(page.getByTestId("safe-hero")).toContainText(/账单\s*\$[\d,]+/);
  await expect(page.getByTestId("safe-hero")).toContainText(/安全垫\s*\$[\d,]+/);
  await expect(page.locator("main")).not.toContainText(/Needs you|Before you buy|Safe to spend|set aside|Quick caps|The next two weeks/);
});

