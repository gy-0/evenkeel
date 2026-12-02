import { test, expect } from "@playwright/test";

// Reflow (pattern h): a dismissed "Needs you" row fades in place while the rows below slide up into its gap,
// one after another; nothing animates height.
test.use({ reducedMotion: "no-preference" });

test("dismissing a row: the rows below slide up into its place, staggered, and the dismissed row only fades", async ({ page }) => {
  await page.goto("/?demo=maya");
  await page.getByTestId("cash-planning").locator("summary").first().click();
  const list = page.getByRole("region", { name: "Needs you" }).locator("li");
  await expect(list.nth(1)).toBeVisible();
  const n = await list.count();
  expect(n).toBeGreaterThanOrEqual(2);
  const first = list.first();
  const title = (await first.getAttribute("data-need"))!;
  const dismiss = first.getByRole("button", { name: /^Dismiss / });
  // sample every row's transform, opacity and height each frame from the click on
  await page.evaluate(() => {
    const w = window as unknown as { frames: { y: number[]; op: number; h: number }[] };
    w.frames = [];
    const ul = document.querySelector('section[aria-label="Needs you"] ul')!;
    const rows = [...ul.querySelectorAll<HTMLElement>(":scope > li")];
    const t0 = performance.now();
    const tick = () => {
      w.frames.push({ y: rows.slice(1).map((r) => new DOMMatrix(getComputedStyle(r).transform).m42), op: Number(getComputedStyle(rows[0]).opacity), h: rows[0].getBoundingClientRect().height });
      if (performance.now() - t0 < 900) requestAnimationFrame(tick);
    };
    document.addEventListener("click", () => requestAnimationFrame(tick), { once: true, capture: true });
  });
  await dismiss.click();
  await page.waitForTimeout(1000);
  const frames = await page.evaluate(() => (window as unknown as { frames: { y: number[]; op: number; h: number }[] }).frames);
  const lift = frames.map((f) => f.y[0]);
  // the next row starts where it was (pushed down by the gap) and slides up to rest
  expect(Math.max(...lift)).toBeGreaterThan(20);
  expect(lift[lift.length - 1]).toBeCloseTo(0, 0);
  for (let i = 1; i < lift.length; i++) expect(lift[i]).toBeLessThanOrEqual(lift[i - 1] + 0.5);
  // the row after it is a beat behind
  const peak = (r: number) => frames.reduce((b, f, i) => (f.y[r] > frames[b].y[r] ? i : b), 0);
  if (frames[0].y.length > 1 && Math.max(...frames.map((f) => f.y[1])) > 2) expect(peak(1)).toBeGreaterThanOrEqual(peak(0));
  // the dismissed row fades out and never shrinks
  const h0 = frames[0].h;
  for (const f of frames) if (f.h > 0) expect(Math.abs(f.h - h0)).toBeLessThan(1);
  expect(Math.min(...frames.map((f) => f.op))).toBeLessThan(0.1);
  expect(title).toBeTruthy();
});

test("a row is exactly as tall as its content: the dismiss cross floats in the corner, no red backing shows at rest", async ({ page }) => {
  await page.goto("/?demo=maya");
  await page.getByTestId("cash-planning").locator("summary").first().click();
  const rows = page.getByRole("region", { name: "Needs you" }).locator("li");
  await expect(rows.first()).toBeVisible();
  const gaps = await rows.evaluateAll((lis) => lis.map((li) => li.getBoundingClientRect().height - li.querySelector("[data-swipe-row]")!.getBoundingClientRect().height));
  for (const g of gaps) expect(g).toBeLessThanOrEqual(1); // at most the 1px divider
  const cross = rows.first().getByRole("button", { name: /^Dismiss / });
  expect(await cross.evaluate((b) => getComputedStyle(b).position)).toBe("absolute");
});
