import { expect, test } from "@playwright/test";

// Round 1 of the redesign is approved and now the default; these keep its hierarchy. ?design=next shows the next proposal.
const IPHONE = { viewport: { width: 390, height: 664 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };

test.describe("phone", () => {
  test.use(IPHONE);

  test("net worth: the number is on the first screen, above the chart", async ({ page }) => {
    await page.goto("/?demo=maya&tab=money&view=accounts&design=next");
    const fig = page.getByTestId("networth-figure");
    await expect(fig).toBeVisible();
    const f = (await fig.boundingBox())!;
    const chart = (await page.locator(".recharts-surface").first().boundingBox())!;
    expect(f.y + f.height).toBeLessThan(chart.y);          // number before chart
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

  test("transactions: one row of search and filters, a live summary, rows start high", async ({ page }) => {
    await page.goto("/?demo=maya&tab=money&view=transactions&design=next");
    await expect(page.getByTestId("txn-summary")).toBeVisible();
    const first = (await page.getByRole("button", { name: /^Open transaction details/ }).first().boundingBox())!;
    expect(first.y).toBeLessThan(420);
    await page.getByRole("button", { name: "Filters" }).click();
    await expect(page.getByRole("dialog")).toContainText("Category");
  });
});

test("desktop: scrubbing the chart turns the number into that day's value and back", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?demo=maya&tab=money&view=accounts&design=next");
  const fig = page.getByTestId("networth-figure");
  await expect(fig).toBeVisible();
  const today = await fig.getAttribute("data-value");
  const box = (await page.locator(".recharts-surface").first().boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2);
  await expect.poll(() => fig.getAttribute("data-value")).not.toBe(today);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height + 200);
  await expect.poll(() => fig.getAttribute("data-value")).toBe(today);
});

test("the preview switch flips the proposal under review: a compact trend band under the number", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money&view=accounts&design=next");
  const chart = page.getByRole("region", { name: "Net worth" }).locator("[data-slot=chart]").first();
  await expect(chart).toBeVisible();
  const compact = (await chart.boundingBox())!.height;
  await page.getByRole("button", { name: "Current" }).click();
  await expect.poll(async () => (await chart.boundingBox())!.height).toBeGreaterThan(compact + 40);
  await page.getByRole("button", { name: "New" }).click();
  await expect.poll(async () => (await chart.boundingBox())!.height).toBe(compact);
});
