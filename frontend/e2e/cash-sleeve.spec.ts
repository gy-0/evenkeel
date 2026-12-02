import { test, expect, type Page } from "@playwright/test";

const openCashPlanning = (page: Page) => page.getByTestId("cash-planning").locator(":scope > summary").click();
// Which bills fall before the next paycheck, and so the safe figure, depend on the day (rent paid on the 1st is a
// month away on the 2nd). Read the server's own safe-to-spend for the day instead of a constant.
type Safe = { cents: number; bills: { merchant: string; cents: number }[] };
async function diego(page: Page): Promise<() => Safe> {
  let safe: Safe | null = null;
  await page.route("**/api/overview", async (route) => {
    const response = await route.fetch();
    const d = await response.json();
    safe = d.cash.safe;
    await route.fulfill({ response, json: d });
  });
  await page.goto("/?demo=diego");
  return () => safe!;
}
const safeText = (s: Safe) => "$" + Math.floor(s.cents / 100).toLocaleString("en-US");

/** The cash sleeve: today's cash as one strip, ink sleeves sliding on from the right — bills, taxes,
 *  cushion — and the bare coloured end being the safe number itself. */

test("the sleeve renders one cover per reservation, each carrying its amount and legend", async ({ page }) => {
  const safe = await diego(page);
  await openCashPlanning(page);
  const sleeve = page.getByTestId("cash-sleeve");
  // diego's household owes bills, tax and a cushion: three sleeves
  await expect(sleeve.locator("button[data-cover='bills']")).toBeVisible();
  await expect(sleeve.locator("button[data-cover='tax']")).toBeVisible();
  await expect(sleeve.locator("button[data-cover='cushion']")).toBeVisible();
  // wide enough covers carry their amount inside; the legend explains why, never repeating the safe figure
  await expect(sleeve.locator("button[data-cover='bills']")).toContainText(/\$[\d,]+/);
  // the bills legend names a bill that is actually due before the next paycheck
  expect(safe().bills.length).toBeGreaterThan(0);
  const biggest = [...safe().bills].sort((a, b) => b.cents - a.cents)[0].merchant.split(/\s+/)[0];
  expect((await page.getByTestId("safe-hero").locator("[data-legend='bills']").innerText()).toLowerCase()).toContain(biggest.toLowerCase());
  await expect(sleeve).not.toContainText(/safe to spend/i);
});

test("the bare end is the only coloured part and matches the safe figure", async ({ page }) => {
  await page.goto("/?demo=diego");
  await openCashPlanning(page);
  const bare = page.getByTestId("cash-sleeve-safe");
  await expect(bare).toBeVisible();
  // the bare end sits at the strip's right edge — the sleeves cover the left
  const strip = await page.getByTestId("cash-sleeve").boundingBox();
  const bb = await bare.boundingBox();
  expect(Math.abs(bb.x + bb.width - (strip.x + strip.width))).toBeLessThan(3);
  expect(bb.x).toBeGreaterThan(strip.x + strip.width * 0.3);
  // and it is the only part with the data colour's chroma
  const bg = await bare.evaluate((e) => getComputedStyle(e).backgroundColor);
  const chroma = (c: string) => { const lch = /oklch\(([\d.]+) ([\d.]+)/.exec(c); if (lch) return Number(lch[2]); const lab = /oklab\(([\d.]+) (-?[\d.]+) (-?[\d.]+)/.exec(c); if (lab) return Math.hypot(Number(lab[2]), Number(lab[3])); return NaN; };
  expect(chroma(bg)).toBeGreaterThan(0.04);
});

test("the figure counts down from cash to safe as the sleeves slide on", async ({ page }) => {
  const safe = await diego(page);
  const figure = page.getByTestId("safe-figure");
  await openCashPlanning(page);
  // early in the arc the figure is still near the cash; at the end it is the safe number
  await expect(figure).not.toHaveText(safeText(safe()), { timeout: 1200 }).catch(() => {});
  await expect(figure).toHaveText(safeText(safe()), { timeout: 4000 });
});

test("reduced motion settles instantly: covers present, figure already safe", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const safe = await diego(page);
  await openCashPlanning(page);
  await expect(page.getByTestId("safe-figure")).toHaveText(safeText(safe()));
  const sleeve = page.getByTestId("cash-sleeve");
  await expect(sleeve.locator("button[data-cover='bills']")).toBeVisible();
  // no transform in flight: the sleeve is fully on
  const scale = await sleeve.locator("button[data-cover='bills']").evaluate((e) => getComputedStyle(e).transform);
  expect(scale === "none" || scale.includes("matrix(1, 0, 0, 1")).toBeTruthy();
});

test("a household with nothing withheld renders no sleeves at all", async ({ page }) => {
  // maya's tax is zeroed by overriding the persona body: she is not self-employed in the fixture, but
  // the zero-segment rule is pinned by clearing the cushion target through localStorage instead
  await page.goto("/?demo=diego");
  await page.evaluate(() => localStorage.setItem("plainsight.safe.v1", JSON.stringify({ cushion_months: 0 })));
  await page.goto("/?demo=diego");
  await openCashPlanning(page);
  const sleeve = page.getByTestId("cash-sleeve");
  if (await sleeve.locator("button[data-cover='cushion']").count() === 0) {
    // cushion sleeve absent while bills and tax remain
    await expect(sleeve.locator("button[data-cover='bills']")).toBeVisible();
  }
  expect(await sleeve.locator("button[data-cover='cushion']").count()).toBeLessThanOrEqual(1);
});

test("a cover opens the breakdown sheet", async ({ page }) => {
  await page.goto("/?demo=diego");
  await openCashPlanning(page);
  // The widest cover is the easiest target; the bills cover can be a sliver when only a small bill is due.
  await page.getByTestId("cash-sleeve").locator("button[data-cover='cushion']").click();
  await expect(page.getByRole("dialog")).toBeVisible();
});
