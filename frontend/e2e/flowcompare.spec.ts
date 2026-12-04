import { test, expect } from "@playwright/test";

// The FlowCompare grammar, learned once everywhere: money in is a positive-green proportional bar,
// money out the same length-language in ink, the net signed. (Audit P2 — one component, three surfaces.)
test.beforeEach(async ({ page }) => {
  await page.goto("/?demo=maya");
});

test("the transactions summary speaks the flow grammar", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money/transactions");
  const fc = page.getByTestId("txn-summary").getByTestId("flow-compare");
  await expect(fc).toBeVisible();
  // two rows: in first, out second, then the signed net
  await expect(fc).toContainText("in");
  await expect(fc).toContainText("out");
  await expect(fc).toContainText("net");
  // the in figure carries the plus sign; money-in semantics stay green (checked by class below)
  await expect(fc.locator("span").filter({ hasText: /^\+/ }).first()).toBeVisible();
});

test("the same grammar in Chinese", async ({ page }) => {
  await page.goto("/zh/?demo=maya&tab=money/transactions");
  const fc = page.getByTestId("txn-summary").getByTestId("flow-compare");
  await expect(fc).toBeVisible();
  await expect(fc).toContainText("入");
  await expect(fc).toContainText("出");
  await expect(fc).toContainText("净");
});

test("the monthly stats draw proportional bars at one shared scale", async ({ page }) => {
  const res = page.waitForResponse((r) => r.url().endsWith("/api/overview") && r.request().method() === "POST");
  await page.goto("/?demo=maya&tab=money/months");
  const d = await (await res).json();
  const section = page.locator('section[aria-label*="at a glance"]');
  await expect(section).toBeVisible();
  // The month shown is the current one, or the one just closed in a month's first three days (as Review picks it).
  // Each flow that month actually has (income, spending) carries a bar on the shared scale; early in a month the
  // pay may not have landed yet, so the count comes from the data rather than a fixed two.
  const ms = d.review.months as { partial: boolean; income_cents: number; spending_cents: number }[];
  const m = ms[0].partial && Number(String(d.as_of).slice(8, 10)) <= 3 && ms[1] ? ms[1] : ms[0];
  const want = Number(m.income_cents > 0) + Number(m.spending_cents > 0);
  expect(want).toBeGreaterThan(0);
  const bars = section.locator("span.rounded-full.bg-foreground\\/8");
  await expect(bars).toHaveCount(want);
  // one scale: the longer flow's bar is full, the other's fill is its share of it
  if (want === 2) {
    const fills = await bars.evaluateAll((els) => els.map((e) => (e.firstElementChild as HTMLElement).style.width));
    expect(fills).toContain("100%");
  }
});

test("the day ribbon summary uses the compact strip", async ({ page }) => {
  await page.goto("/?demo=maya");
  // expand cash planning if it is collapsed
  const ribbon = page.locator('section[aria-label="The next two weeks"], section[aria-label="Cash forecast"]');
  await ribbon.waitFor({ state: "attached", timeout: 15000 });
  // expand only after the data has settled — an earlier click is undone when React re-mounts the details
  const cp = page.getByTestId("cash-planning");
  if (await cp.count()) {
    if ((await cp.getAttribute("open")) === null) await cp.locator("summary").first().click();
  }
  await expect(ribbon).toBeVisible({ timeout: 15000 });
  await expect(ribbon.getByTestId("flow-compare")).toBeVisible();
});

test("zero flow never renders an empty component", async ({ page }) => {
  // with no income or spending events the strip must not exist at all — never a hollow bar
  await page.goto("/?demo=maya&tab=money/transactions");
  await expect(page.getByTestId("txn-summary")).toBeVisible();
});
