import { expect, test, type Page } from "@playwright/test";

type Brief = { month: string; partial: boolean; income_cents: number; essentials_cents: number; flexible_cents: number; tax_fees_cents: number; net_cents: number; savings_rate: number | null };
type Overview = { as_of: string; review: { months: Brief[] } };

/** Opens Maya's months with the demo's "today" moved to `day` of its latest month, so the test never depends on the calendar. */
async function openMonths(page: Page, day: number, lang = "en"): Promise<Overview> {
  let data: Overview | null = null;
  await page.route("**/api/overview", async (route) => {
    const response = await route.fetch();
    const d = (await response.json()) as Overview;
    d.review.months[0].partial = true;
    d.as_of = `${d.review.months[0].month}-${String(day).padStart(2, "0")}`;
    data = d;
    await route.fulfill({ response, json: d });
  });
  await page.addInitScript((l) => localStorage.setItem("plainsight.lang", l), lang);
  await page.goto("/?demo=maya&tab=money/months");
  await page.keyboard.press("Escape").catch(() => {});
  await expect(page.getByTestId("month-receipt")).toBeVisible();
  return data!;
}

test.use({ reducedMotion: "reduce" });

test("the receipt adds up: money in, minus each line out, is what was kept", async ({ page }) => {
  const d = await openMonths(page, 2);
  const receipt = page.getByTestId("month-receipt");
  const cents = async (k: string) => Number(await receipt.locator(`[data-line="${k}"]`).getAttribute("data-cents"));
  const lines = await receipt.locator("[data-cents]").evaluateAll((els) => els.map((e) => [e.getAttribute("data-line"), Number(e.getAttribute("data-cents"))] as const));
  const kept = await cents("kept");
  const flows = lines.filter(([k]) => k !== "kept").reduce((n, [, c]) => n + c, 0);
  expect(flows).toBe(kept);
  const m = d.review.months[1];
  expect(kept).toBe(m.net_cents);
  expect(await cents("income")).toBe(m.income_cents);
});

test("in a month's first three days the receipt is last month's; later it is this month's, so far", async ({ page }) => {
  const early = await openMonths(page, 3);
  // the picker shows short month names; the full name (and "so far" for the running month) is its accessible name
  const picked = page.getByRole("group", { name: "Select month" }).getByRole("button", { pressed: true });
  await expect(picked).toHaveAccessibleName(/\d{4}/);
  await expect(picked).not.toHaveAccessibleName(/so far/);
  await expect(page.getByTestId("month-receipt")).toHaveAttribute("aria-label", new RegExp(monthName(early.review.months[1].month)));
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await openMonths(page, 15);
  await expect(page.getByTestId("month-receipt")).toContainText("so far");
  await expect(page.getByTestId("month-receipt").locator('[data-line="spent"]')).toBeVisible();
});

test.describe("phone, Chinese", () => {
  test.use({ viewport: { width: 375, height: 812 } });
  test("the receipt fits the screen and speaks Chinese", async ({ page }) => {
    await openMonths(page, 2, "zh");
    const receipt = page.getByTestId("month-receipt");
    await expect(receipt).toContainText("收入");
    await expect(receipt).toContainText("存下");
    const box = (await receipt.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
});

function monthName(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  return ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1] + " " + y;
}

test.describe("printing", () => {
  test.use({ reducedMotion: "no-preference" });
  test("the receipt rises out of the slot header first, in a smooth feed rather than steps", async ({ page }) => {
    await page.goto("/?demo=maya&tab=money/months");
    const paper = page.getByTestId("month-receipt").locator(".receipt");
    await paper.waitFor();
    // sample the paper's offset every frame while it prints
    const ys = await paper.evaluate((el) => new Promise<number[]>((done) => {
      const out: number[] = []; const t0 = performance.now();
      const tick = () => { out.push(new DOMMatrix(getComputedStyle(el).transform).m42); if (performance.now() - t0 < 2400) requestAnimationFrame(tick); else done(out); };
      requestAnimationFrame(tick);
    }));
    const moving = ys.filter((y) => y > 0.5);
    expect(moving.length).toBeGreaterThan(20);                        // it was printing, frame after frame
    expect(Math.max(...ys)).toBeGreaterThan(100);                     // it started below the slot and rose
    for (let i = 1; i < moving.length; i++) expect(moving[i]).toBeLessThanOrEqual(moving[i - 1] + 0.5); // only ever upward
    const distinct = new Set(moving.map((y) => Math.round(y))).size;
    expect(distinct).toBeGreaterThan(20);                             // a continuous feed, not a handful of jumps
    await expect.poll(() => paper.evaluate((el) => getComputedStyle(el).transform)).toBe("none");
  });
});

test.describe("another month", () => {
  test.use({ reducedMotion: "no-preference" });
  test("picking another month keeps the same paper: amounts roll to the new figures and lines slide, nothing reprints", async ({ page }) => {
    await page.goto("/?demo=maya&tab=money/months");
    const receipt = page.getByTestId("month-receipt");
    const paper = receipt.locator(".receipt");
    await expect.poll(() => paper.evaluate((el) => getComputedStyle(el).transform)).toBe("none"); // the first print finished
    await paper.evaluate((el) => { (el as HTMLElement & { mark?: boolean }).mark = true; });
    const income = receipt.locator('[data-line="income"] dd');
    const before = await income.innerText();
    const picker = page.getByRole("group", { name: "Select month" }).filter({ visible: true });
    const other = picker.locator("button[aria-pressed=false]").first();
    const target = await other.getAttribute("aria-label");
    await other.click();
    await expect(receipt).toHaveAttribute("aria-label", new RegExp(target!.split(",")[0]));
    // sample the money-in figure while it moves: it passes through values between the two months
    const frames = await income.evaluate((el) => new Promise<string[]>((done) => {
      const out: string[] = []; const t0 = performance.now();
      const tick = () => { out.push(el.textContent ?? ""); if (performance.now() - t0 < 900) requestAnimationFrame(tick); else done(out); };
      requestAnimationFrame(tick);
    }));
    const after = frames[frames.length - 1];
    expect(after).not.toBe(before);
    expect(new Set(frames).size).toBeGreaterThan(3); // a roll, not a swap
    // the same paper element: no reprint, no paper feed
    expect(await paper.evaluate((el) => !!(el as HTMLElement & { mark?: boolean }).mark)).toBe(true);
    expect(await paper.evaluate((el) => getComputedStyle(el).transform)).toBe("none");
    await expect(income).toHaveText(after);
  });
});
