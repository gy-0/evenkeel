import { expect, test, type Page } from "@playwright/test";
import type { Forecast } from "../src/api";

test.afterEach(async ({ page }) => {
  // Drain in-flight route handlers before teardown: context.close() disposes route.fetch()
  // response bodies first, and a handler still reading response.json() would then crash with
  // "Response has been disposed". See close-revisit.spec.ts for the full anatomy of that race.
  await page.unrouteAll({ behavior: "wait" });
});

/** FortnightFloat: the two-week forecast as a body of water (visual-engagement-audit component 2).
 *  These tests pin the honest scale, the buoy spatial binding, the critical level, the flags and the mobile grid. */

type Day = Forecast["days"][number];
const span14 = (base: Day[]): Day[] => {
  const out = [...base];
  for (let i = base.length; i < 14; i++) {
    const dt = new Date(Date.UTC(2026, 3, 1 + i));
    out.push({ date: dt.toISOString().slice(0, 10), cents: base[base.length - 1].cents, events: [] });
  }
  return out;
};

async function forecast(page: Page, rows: Day[], safeCents = 0) {
  await page.route("**/api/overview", async route => {
    const response = await route.fetch();
    const overview = await response.json();
    overview.as_of = rows[0].date;
    overview.forecast.days = rows;
    overview.forecast.safe_cents = safeCents;
    await route.fulfill({ response, json: overview });
  });
  await page.goto("/?demo=maya");
  await page.getByTestId("cash-planning").locator(":scope > summary").click();
}

// A fortnight that dips under the critical level around day 5, then recovers.
const dipping: Day[] = span14([
  { date: "2026-04-01", cents: 250000, events: [] },
  { date: "2026-04-02", cents: 210000, events: [{ label: "Phone", cents: -40000, kind: "bill" }] },
  { date: "2026-04-03", cents: 150000, events: [{ label: "Rent", cents: -60000, kind: "bill" }] },
  { date: "2026-04-04", cents: 90000, events: [
    { label: "Internet", cents: -3000, kind: "bill" },
    { label: "Gym", cents: -3500, kind: "bill" },
    { label: "Car", cents: -53500, kind: "bill" },
  ] },
  { date: "2026-04-05", cents: 45000, events: [{ label: "Visa", cents: -45000, kind: "card_payment" }] },
  { date: "2026-04-06", cents: 45000, events: [] },
  { date: "2026-04-07", cents: 145000, events: [{ label: "Paycheck", cents: 100000, kind: "income" }] },
]);

test("the scale is anchored at zero, not min-max stretched", async ({ page }) => {
  await forecast(page, dipping, 30000);
  const stage = page.getByTestId("float-stage");
  await expect(stage).toBeVisible();
  expect(Number(await stage.getAttribute("data-scale-bottom"))).toBeLessThanOrEqual(0);
  expect(Number(await stage.getAttribute("data-scale-top"))).toBeGreaterThanOrEqual(250000);
});

test("the critical level is a dashed line across the water", async ({ page }) => {
  await forecast(page, dipping, 30000);
  const svg = page.getByTestId("float-stage").locator("svg");
  const dash = svg.locator('line[stroke-dasharray]');
  await expect(dash).toHaveCount(1);
  await expect(page.getByText("critical", { exact: true })).toBeVisible();
});

test("water under the level wears the risk fill", async ({ page }) => {
  await forecast(page, dipping, 30000);
  const svg = page.getByTestId("float-stage").locator("svg");
  const riskPath = svg.locator('path[fill*="risk"]');
  await expect(riskPath).toHaveCount(1);
  // the risk fill exists only because the surface really dips: a safe fortnight has none.
  // (the path collapses to a zero-area line at the critical level — it stays in the DOM, so measure its area)
  const h1 = await riskPath.evaluate(el => (el as SVGGraphicsElement).getBBox().height);
  expect(h1).toBeGreaterThan(5);
  const safeDays: Day[] = span14(dipping.map((x, i) => ({ ...x, cents: x.cents + 300000, events: i === 0 ? [] : x.events })));
  await forecast(page, safeDays, 250000);
  const flatRisk = page.getByTestId("float-stage").locator("svg").locator('path[fill*="risk"]');
  const h2 = await flatRisk.evaluate(el => (el as SVGGraphicsElement).getBBox().height);
  expect(h2).toBeLessThanOrEqual(0.5);
});

test("every buoy stays at its day's x position, stacked vertically on crowded days", async ({ page }) => {
  await forecast(page, dipping, 30000);
  // the buoys stagger in; measuring a bounding box mid-animation would read a half-scale circle
  await page.waitForTimeout(1800);
  const buoys = page.locator("[data-buoy]");
  const count = await buoys.count();
  expect(count).toBe(7);
  // the three Apr 4 events share one x position (their day), stacked at different heights
  const day4 = page.locator('[data-buoy][data-x="0.25"]');
  expect(await day4.count()).toBe(3);
  const ys: number[] = [];
  for (const b of await day4.all()) {
    const box = (await b.boundingBox())!;
    ys.push(box.y);
  }
  const unique = new Set(ys.map(y => Math.round(y / 4)));
  expect(unique.size).toBe(3);
  // and income is a solid positive disc while outflows are hollow rings
  const income = page.locator('[data-buoy][data-kind="income"]');
  const incomeBg = await income.evaluate(el => getComputedStyle(el.querySelector("span")!).backgroundColor);
  const bill = page.locator('[data-buoy][data-kind="bill"]').first();
  const billBg = await bill.evaluate(el => getComputedStyle(el.querySelector("span")!).backgroundColor);
  expect(incomeBg).not.toBe(billBg);
  expect(billBg).toBe("rgba(0, 0, 0, 0)");
  // touch targets are at least 24px even though the smallest disc is 6px
  for (const b of await buoys.all()) {
    const box = (await b.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(24);
    expect(box.height).toBeGreaterThanOrEqual(24);
  }
});

test("the lowest day carries the flag", async ({ page }) => {
  await forecast(page, dipping, 30000);
  const flag = page.getByTestId("ribbon-low-flag");
  await expect(flag).toBeVisible();
  await expect(flag).toContainText("$450");
  await expect(flag).toContainText("Apr 5");
});

test("a fortnight that never ducks under the level earns a roomiest-day flag", async ({ page }) => {
  const floating: Day[] = span14(dipping.map(x => ({ ...x, cents: x.cents + 300000 })));
  await forecast(page, floating, 250000);
  const flag = page.getByTestId("ribbon-roomiest-flag");
  await expect(flag).toBeVisible();
  await expect(flag).toContainText("Roomiest");
  // but it disappears the moment the water ducks
  await forecast(page, dipping, 30000);
  await expect(page.getByTestId("ribbon-roomiest-flag")).toHaveCount(0);
});

test("the fortnight net reads as the shared FlowCompare, not a line of small type", async ({ page }) => {
  await forecast(page, dipping, 30000);
  const region = page.getByRole("region", { name: /cash forecast|the next two weeks/i });
  await expect(region.locator(".flow-compare")).toBeVisible();
});

test("a phone shows seven days per screen without horizontal page overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await forecast(page, dipping, 30000);
  const ribbon = page.getByTestId("ribbon-scroll");
  await expect(ribbon).toBeVisible();
  // no page-level horizontal overflow
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  // seven full days per screen: one column is exactly 48 CSS px on a phone, and the visible window
  // holds at least seven of them but not nine — the eighth peeks from under the blur
  const geom = await ribbon.evaluate(el => {
    const col = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--ribbon-col"));
    return { col, clientW: el.clientWidth, scrollW: el.scrollWidth };
  });
  expect(geom.col).toBe(48);
  expect(geom.clientW / geom.col).toBeGreaterThanOrEqual(7);
  expect(geom.clientW / geom.col).toBeLessThan(9);
  expect(geom.scrollW).toBeGreaterThan(geom.clientW);
});
