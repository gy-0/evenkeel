import { test, expect, type Page } from "@playwright/test";

/** The landing's scroll story sits between the hero and Ask and draws the product's one job: five banks' apps
 *  gathered into one ledger whose total is its rows, then that net worth over time. Its stage really sticks (an
 *  overflow-x:hidden ancestor once made the page its own scroller and the stage scrolled away with the text). */

const usd = (cents: number) => (cents < 0 ? "−" : "") + "$" + (Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Scroll so the story is `screens` viewports in: 0 is act 1, 1 is act 2, 2 is act 3. */
async function scrollInto(page: Page, screens: number) {
  await page.evaluate((n) => {
    const s = document.querySelector("[data-testid=landing-scene]") as HTMLElement;
    window.scrollTo(0, s.getBoundingClientRect().top + window.scrollY + n * window.innerHeight);
  }, screens);
}

async function rowsAndTotal(page: Page, root = page.getByTestId("landing-scene")) {
  const rows = await root.getByTestId("story-row").evaluateAll((els) => els.map((e) => Number(e.getAttribute("data-cents"))));
  const total = Number(await root.getByTestId("story-total").first().getAttribute("data-cents"));
  return { rows, total };
}

test("the story sits between the hero and Ask, its stage sticks, and act 2's total is its rows", async ({ page }) => {
  await page.goto("/");
  const scene = page.getByTestId("landing-scene");
  await expect(scene).toBeAttached({ timeout: 15000 });
  const order = await page.evaluate(() => {
    const at = (sel: string) => document.querySelector(sel)!.getBoundingClientRect().top + window.scrollY;
    return [at(".brand-hero"), at("[data-testid=landing-scene]"), at("#ask-demo")];
  });
  expect(order[0]).toBeLessThan(order[1]);
  expect(order[1]).toBeLessThan(order[2]);
  await expect(scene.getByRole("heading", { name: "Your money lives in pieces." })).toBeAttached();
  await expect(scene.getByText(/Safe to spend/i)).toHaveCount(0);

  // Act 1: nothing has been added up yet.
  await scrollInto(page, 0);
  await expect.poll(async () => (await rowsAndTotal(page)).total).toBe(0);

  // Act 2: the stage is pinned and the total is exactly the six rows it shows, as cents and as text.
  await scrollInto(page, 1);
  await expect.poll(() => page.evaluate(() => document.querySelector(".story__stage")!.getBoundingClientRect().top)).toBe(0);
  await expect(scene.getByRole("heading", { name: "Pulled into one place." })).toBeInViewport();
  const { rows } = await rowsAndTotal(page);
  expect(rows).toHaveLength(6);
  const sum = rows.reduce((s, x) => s + x, 0);
  await expect.poll(async () => (await rowsAndTotal(page)).total).toBe(sum);
  await expect(scene.getByTestId("story-total")).toHaveText(usd(sum));

  // Act 3: the dot has walked to today, where the line's value is the same total.
  await scrollInto(page, 2);
  await expect.poll(() => scene.getByTestId("story-day-value").getAttribute("data-cents")).toBe(String(sum));

  // Scrolling back takes the rows apart again.
  await scrollInto(page, 0);
  await expect.poll(async () => (await rowsAndTotal(page)).total).toBe(0);
});

test.describe("phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });
  test("Chinese story fits a phone without sideways scroll", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("plainsight.lang", "zh"));
    await page.goto("/");
    const scene = page.getByTestId("landing-scene");
    await expect(scene.getByRole("heading", { name: "钱散在好几个地方。" })).toBeAttached({ timeout: 15000 });
    for (const n of [0, 1, 2]) {
      await scrollInto(page, n);
      await page.waitForTimeout(150);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    }
    await expect(scene.getByRole("heading", { name: "看清全局怎么变。" })).toBeInViewport();
    // The picture stays inside the phone's width.
    const box = await scene.locator(".story-canvas").boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(375);
  });
});

test("reduced motion draws each act finished, next to its words", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto("/");
  const scene = page.getByTestId("landing-scene");
  await expect(scene.getByRole("heading", { name: "Watch the whole picture move." })).toBeAttached({ timeout: 15000 });
  // Nothing is pinned: three acts, each with its own still picture.
  await expect(scene.locator(".story__stage")).toHaveCount(0);
  await expect(scene.locator(".story-pic")).toHaveCount(3);
  const act2 = scene.locator("[data-act='2']");
  const { rows, total } = await rowsAndTotal(page, act2);
  expect(total).toBe(rows.reduce((s, x) => s + x, 0));
  await expect(act2.getByTestId("story-total")).toHaveText(usd(total));
  await expect(scene.locator("[data-act='1']").getByTestId("story-total")).toHaveAttribute("data-cents", "0");
  await expect(scene.locator("[data-act='3']").getByTestId("story-day-value")).toHaveAttribute("data-cents", String(total));
  await context.close();
});
