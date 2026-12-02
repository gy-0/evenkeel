import { test, expect, type Page } from "@playwright/test";

/** The landing's scroll story sits between the hero and Ask, tells the aggregation story in both languages,
 *  and its stage really sticks: an overflow-x:hidden ancestor once made the page its own scroller and the
 *  stage scrolled away with the text. */

async function scrollInto(page: Page, screens: number) {
  await page.evaluate((n) => {
    const s = document.querySelector(".ps-scene") as HTMLElement;
    window.scrollTo(0, s.getBoundingClientRect().top + window.scrollY + n * window.innerHeight);
  }, screens);
}

test("the story sits between the hero and Ask, and its stage sticks while the acts scroll", async ({ page }) => {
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
  // The still frame is a picture, not copy: no baked-in English labels that a Chinese page can't translate.
  const poster = await page.evaluate(() => getComputedStyle(document.querySelector(".ps-scene__poster")!).backgroundImage);
  expect(decodeURIComponent(poster)).not.toMatch(/<text/);
  await scrollInto(page, 1.2);
  await expect.poll(() => page.evaluate(() => document.querySelector(".ps-scene__stage")!.getBoundingClientRect().top)).toBe(0);
  await expect(scene.getByRole("heading", { name: "Pulled into one place." })).toBeInViewport();
});

test.describe("phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });
  test("Chinese story fits a phone without sideways scroll", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("plainsight.lang", "zh"));
    await page.goto("/");
    const scene = page.getByTestId("landing-scene");
    await expect(scene.getByRole("heading", { name: "钱散在好几个地方。" })).toBeAttached({ timeout: 15000 });
    await scrollInto(page, 2.2);
    await expect(scene.getByRole("heading", { name: "看清全局怎么变。" })).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
});

test("reduced motion keeps the words and a still frame", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto("/");
  const scene = page.getByTestId("landing-scene");
  await expect(scene.getByRole("heading", { name: "Watch the whole picture move." })).toBeAttached({ timeout: 15000 });
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.querySelector(".ps-scene canvas") as HTMLElement).opacity)).toBe("0");
  await context.close();
});
