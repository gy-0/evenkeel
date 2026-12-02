import { test, expect, type Page } from "@playwright/test";

// One type scale (index.css "Type scale"): a section heading looks the same on every page, and the landing
// page has a single section-heading tier instead of a dozen hand-picked sizes.

const look = (page: Page, name: string | RegExp) =>
  page.getByRole("heading", { name, level: 2 }).first().evaluate((e) => {
    const s = getComputedStyle(e);
    return `${s.fontFamily.split(",")[0]} ${s.fontSize} ${s.fontWeight}`;
  });

test("a section heading is the same size and weight on Today, Months and Accounts", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?demo=maya");
  const today = await look(page, "Recent transactions");
  const institutions = await look(page, "Institutions");
  await page.goto("/?demo=maya&tab=money/months#changes");
  const months = await look(page, "Biggest category swings");
  await page.goto("/?demo=maya&tab=money/accounts");
  const accounts = await look(page, /^Accounts$/);
  const all = [today, institutions, months, accounts];
  expect(new Set(all).size, all.join(" | ")).toBe(1);
  expect(today).toMatch(/ 20px 550$/);
});

test("the landing page has one section-heading tier", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  // the statement preview is a picture of the product, with its own headings; only the page's sections count
  const sizes = await page.locator("main section h2").evaluateAll((els) => els.filter((e) => !e.closest("[data-testid=bank-preview]")).map((e) => getComputedStyle(e).fontSize));
  expect(sizes.length).toBeGreaterThanOrEqual(4);
  expect(new Set(sizes).size, sizes.join(", ")).toBe(1);
  await page.setViewportSize({ width: 375, height: 812 });
  const phone = await page.locator("main section h2").evaluateAll((els) => els.filter((e) => !e.closest("[data-testid=bank-preview]")).map((e) => getComputedStyle(e).fontSize));
  expect(new Set(phone).size, phone.join(", ")).toBe(1);
  expect(parseFloat(phone[0])).toBeLessThan(parseFloat(sizes[0]));
});

test("the headline's emphasis is italic ink in English and upright in Chinese (Han type has no italic)", async ({ page }) => {
  await page.goto("/");
  const en = page.locator("h1 .hero-em-ink");
  expect(await en.evaluate((e) => getComputedStyle(e).fontStyle)).toBe("italic");
  expect(await en.evaluate((e) => getComputedStyle(e).backgroundImage)).toBe("none");   // no gradient text
  await page.goto("/zh");
  expect(await page.locator("h1 .hero-em-ink").evaluate((e) => getComputedStyle(e).fontStyle)).toBe("normal");
});
