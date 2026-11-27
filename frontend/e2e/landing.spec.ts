import { expect, test, type Page } from "@playwright/test";

// The public landing page at / and /zh: one story, no competitor names, one formula, a height budget.

const BANNED = /Monarch|Copilot|YNAB|Rocket Money|ChatGPT|OpenAI|Grok|Perplexity|DeepSeek/i;

async function renderedText(page: Page) {
  // Let the live Ask examples load, so their text is checked too.
  await page.waitForLoadState("networkidle");
  return page.evaluate(() => document.body.innerText + "\n" + document.title + "\n" +
    Array.from(document.querySelectorAll("meta[content]")).map((m) => m.getAttribute("content")).join("\n"));
}

for (const path of ["/", "/zh"]) {
  test(`no competitor or AI-vendor names on ${path}`, async ({ page }) => {
    await page.goto(path);
    expect(await renderedText(page)).not.toMatch(BANNED);
    // Every FAQ answer too, including the closed ones.
    const answers = await page.locator("#faq details p").allTextContents();
    expect(answers.length).toBeGreaterThan(3);
    for (const a of answers) expect(a).not.toMatch(BANNED);
  });
}

test("the old paycheck-smoothing story is gone from the landing page", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("body")).not.toContainText(/paycheck smoothing|pay yourself a paycheck|steady paycheck/i);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Know what's safe to spend.");
  await page.goto("/zh");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("能花多少，一眼就知道。");
});

test("the calculator is integer-cent cash − bills − tax − cushion", async ({ page }) => {
  await page.goto("/");
  const set = async (label: string, v: string) => { const f = page.getByLabel(label, { exact: true }); await f.fill(v); await f.blur(); };
  await set("Cash in checking and savings", "12345");
  await set("Bills due before your next income", "1234");
  await set("Essentials a month", "2001");
  await page.getByRole("radio", { name: "2" }).click();
  await set("Next income in", "9");
  await page.getByLabel("I pay my own taxes").check();
  await set("Tax rate", "27");
  await set("Income since your last tax payment", "8763");

  // Expected, in integer cents: tax = round(876,300 × 27 / 100) = 236,601; cushion = 2 × 200,100.
  const cash = 1_234_500, bills = 123_400, tax = Math.floor((876_300 * 27 + 50) / 100), cushion = 2 * 200_100;
  const safe = cash - bills - tax - cushion;
  expect(tax).toBe(236_601);
  const result = page.getByTestId("calc-result");
  await expect(result.getByTestId("calc-exact")).toHaveAttribute("data-cents", String(safe));
  await expect(result.getByTestId("calc-exact")).toHaveText("$" + (safe / 100).toLocaleString("en-US", { minimumFractionDigits: 2 }));
  await expect(result).toContainText("− $2,366.01");
  await expect(result).toContainText("− $4,002.00");
  const shown = await result.locator("dd").evaluateAll((els) => els.map((e) => Number(e.getAttribute("data-cents"))));
  // The ledger lines are exactly what the total is made of.
  expect(shown.slice(0, -1).reduce((s, x) => s + x, 0)).toBe(shown[shown.length - 1]);
  const perDay = Math.floor(safe / 9);
  await expect(result).toContainText(`About $${Math.floor(perDay / 100).toLocaleString("en-US")} a day for 9 days.`);

  // Short of the cushion: never a negative "safe to spend", and the gap is said plainly.
  await set("Cash in checking and savings", "500");
  await expect(result.locator("p[data-cents]")).toHaveText("$0");
  await expect(result).toContainText(`short. Your cushion is covering the gap.`);
});

test("the hero and the calculator share one formula", async ({ page }) => {
  await page.goto("/");
  const ledger = page.locator('[aria-label^="Safe to spend before money comes in next"] dd');
  await expect(ledger).toHaveText(["$17,804.36", "− $2,668.20", "− $7,300.00", "− $6,704.00", "$1,132.16"]);
  await expect(page.getByText("About $226 a day for the next 5 days")).toBeVisible();
});

test("desktop landing stays within its height budget", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const path of ["/", "/zh"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const h = await page.evaluate(() => document.documentElement.scrollHeight);
    expect(h, `${path} is ${h}px tall`).toBeLessThanOrEqual(3500);
  }
});

test("nothing on the landing page waits for a scroll to appear", async ({ page }) => {
  await page.goto("/");
  await page.waitForTimeout(400);
  const hidden = await page.evaluate(() => Array.from(document.querySelectorAll("main section, main section > div > *"))
    .filter((e) => !e.closest("[aria-hidden=\"true\"]") && (Number(getComputedStyle(e).opacity) < 0.99 || e.classList.contains("reveal")))
    .map((e) => e.outerHTML.slice(0, 80)));
  expect(hidden).toEqual([]);
  // The Ask demo opens on a finished answer, not an empty frame.
  await expect(page.getByLabel("Ask Plainsight, playing example questions")).toContainText(/\$[\d,]+/);
});

test("the Chinese landing has no stray English paragraphs", async ({ page }) => {
  await page.goto("/zh");
  await page.waitForLoadState("networkidle");
  const stray = await page.evaluate(() => {
    const out: string[] = [];
    for (const el of Array.from(document.querySelectorAll("h1, h2, h3, p, li, dt, summary, button, blockquote, figcaption, label > span"))) {
      const text = (el as HTMLElement).innerText.trim();
      if (!text || /[一-鿿]/.test(text)) continue;
      // Allowed without Chinese: amounts, brand and bank names, short labels like "Plus" or "EN".
      if ((text.match(/[A-Za-z]{2,}/g) ?? []).length >= 3) out.push(text);
    }
    return out;
  });
  expect(stray).toEqual([]);
});

test("the demo CTA opens the Maya demo", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "See a demo" }).click();
  await expect(page).toHaveURL(/\?demo=maya/, { timeout: 15000 });
});

test("link previews describe the new positioning", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Plainsight · Know what's safe to spend");
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", "Plainsight · Know what's safe to spend");
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /\/og\.png$/);
  const png = await page.request.get("/og.png");
  expect(png.ok()).toBeTruthy();
  const buf = await png.body();
  // PNG header: width and height are big-endian at bytes 16 and 20.
  expect([buf.readUInt32BE(16), buf.readUInt32BE(20)]).toEqual([1200, 630]);
});

test("no AI-slop styling comes back: no rainbow conic gradients, no pinging dots, no glass on the app", async ({ page, request }) => {
  await page.goto("/?demo=maya");
  const hrefs = await page.locator("link[rel=stylesheet]").evaluateAll((els) => els.map((e) => (e as HTMLLinkElement).href));
  expect(hrefs.length).toBeGreaterThan(0);
  for (const h of hrefs) {
    const css = await (await request.get(h)).text();
    expect(css).not.toContain("conic-gradient");
    expect(css.toLowerCase()).not.toContain("#a78bfa"); // the violet stop of the old rainbow
  }
  await expect(page.locator(".animate-ping")).toHaveCount(0);
  await page.goto("/");
  await expect(page.locator(".animate-ping")).toHaveCount(0);
});
