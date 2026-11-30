import { expect, test } from "@playwright/test";

// Round 1 of the redesign is approved and now the default; these keep its hierarchy. ?design=next shows the next proposal.
const IPHONE = { viewport: { width: 390, height: 664 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };

test.describe("phone", () => {
  test.use(IPHONE);

  test("net worth: the number is on the first screen, above the chart", async ({ page }) => {
    await page.goto("/?demo=maya&tab=money&view=accounts");
    const fig = page.getByTestId("networth-figure");
    await expect(fig).toBeVisible();
    const f = (await fig.boundingBox())!;
    // The trend is a small line beside the number; no large chart pushes the accounts down.
    const spark = (await page.getByTestId("networth-spark").boundingBox())!;
    expect(spark.y).toBeLessThan(f.y + f.height);
    await expect(page.getByRole("region", { name: "Net worth" }).locator(".recharts-surface")).toHaveCount(0);
    expect(f.y + f.height).toBeLessThan(664 - 80);         // above the tab bar on a phone
    await expect(page.getByRole("heading", { level: 1, name: "Accounts" })).toHaveClass(/sr-only/); // the segmented control names the page
  });

  test("Ask fills the screen: the answer gets most of it", async ({ page }) => {
    await page.goto("/?demo=maya&tab=ask&design=next");
    await page.getByRole("textbox").first().fill("How am I doing financially?");
    await page.keyboard.press("Enter");
    const thread = page.locator(".ask-thread");
    await expect(page.locator(".ask-a").last()).toBeVisible();
    const h = (await thread.boundingBox())!.height;
    expect(h).toBeGreaterThan(300);
    await expect(page.locator("footer")).toBeHidden();
  });

  test("Ask on a phone: the page never scrolls, the conversation does, the composer sits above the tab bar", async ({ page }) => {
    await page.goto("/?demo=maya&tab=ask");
    for (const q of ["How am I doing financially?", "What am I paying for subscriptions?"]) {
      await page.getByRole("textbox").first().fill(q);
      await page.keyboard.press("Enter");
      await expect(page.locator(".ask-a").last()).toBeVisible();
      await expect(page.locator(".ask .ai-orb.is-thinking")).toHaveCount(0);
    }
    const doc = await page.evaluate(() => ({ h: document.documentElement.scrollHeight, vh: innerHeight }));
    expect(doc.h).toBeLessThanOrEqual(doc.vh);                                   // nothing to drag the whole screen with
    const thread = page.locator(".ask-thread");
    expect(await thread.evaluate((t) => getComputedStyle(t).overscrollBehaviorY)).toBe("contain");
    const tall = await thread.evaluate((t) => t.scrollHeight > t.clientHeight);
    if (tall) {
      // the newest answer glides into view first; once that settles the conversation scrolls back to the top
      await expect.poll(async () => { await thread.evaluate((t) => { t.scrollTop = 0; }); return thread.evaluate((t) => t.scrollTop); }).toBe(0);
    }
    const composer = (await page.locator(".ask form").boundingBox())!;
    const tabbar = (await page.getByRole("navigation", { name: "Sections" }).boundingBox())!;
    expect(composer.y + composer.height).toBeLessThanOrEqual(tabbar.y);
  });

  test("transactions: one row of search and filters, a live summary, rows start high", async ({ page }) => {
    await page.goto("/?demo=maya&tab=money&view=transactions&design=next");
    await expect(page.getByTestId("txn-summary")).toBeVisible();
    const first = (await page.getByRole("button", { name: /^Open transaction details/ }).first().boundingBox())!;
    expect(first.y).toBeLessThan(432);   // the FlowCompare strip is one row taller than the old labels
    await page.getByRole("button", { name: "Filters" }).click();
    await expect(page.getByRole("dialog")).toContainText("Category");
  });
});

test("desktop: scrubbing the chart turns the number into that day's value and back", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?demo=maya&tab=money&view=accounts");
  const fig = page.getByTestId("networth-figure");
  await expect(fig).toBeVisible();
  const today = await fig.getAttribute("data-value");
  await page.getByTestId("networth-spark").click();                            // the trend opens into the full chart
  const sheet = page.getByRole("dialog");
  const big = sheet.getByTestId("networth-figure");
  const box = (await sheet.locator(".recharts-surface").first().boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2);
  await expect.poll(() => big.getAttribute("data-value")).not.toBe(today);
  await page.mouse.move(box.x + box.width / 2, box.y - 60);
  await expect.poll(() => big.getAttribute("data-value")).toBe(today);
});

test("net worth: the trend sits beside the number, and opens into the full chart", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money&view=accounts&design=next");
  const fig = page.getByTestId("networth-figure");
  const spark = page.getByTestId("networth-spark");
  await expect(spark).toBeVisible();
  const f = (await fig.boundingBox())!, sp = (await spark.boundingBox())!;
  expect(sp.x).toBeGreaterThan(f.x + f.width);                                 // beside the number, not under it
  expect(Math.abs((sp.y + sp.height / 2) - (f.y + f.height / 2))).toBeLessThan(60);
  await expect(page.getByRole("region", { name: "Net worth" }).locator(".recharts-surface")).toHaveCount(0); // no large chart on the page
  await page.getByRole("button", { name: "Change the period" }).click();
  await page.getByRole("menuitem", { name: "past year" }).click();
  await expect(page.getByRole("button", { name: "Change the period" })).toContainText("past year");
  await spark.click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.locator(".recharts-surface")).toBeVisible();
  await expect(sheet.getByRole("button", { name: "1Y" })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  // One design: there is no before/after switch, and an old ?design=classic link changes nothing.
  await expect(page.getByRole("group", { name: "Design preview" })).toHaveCount(0);
  await page.goto("/?demo=maya&tab=money&view=accounts&design=classic");
  await expect(page.getByTestId("networth-spark")).toBeVisible();
});
