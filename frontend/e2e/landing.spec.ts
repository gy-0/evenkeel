import { expect, test, type Page } from "@playwright/test";

// The public landing page at / and /zh: one story, no competitor names, one formula, a height budget.

const BANNED = /Monarch|Copilot|YNAB|Rocket Money|ChatGPT|OpenAI|Grok|Perplexity|DeepSeek/i;

async function renderedText(page: Page) {
  await page.getByRole("heading", { level: 1 }).waitFor();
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
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("All your money, in one place.");
  await page.goto("/zh");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("所有的钱，都在一处。");
});

test("the calculator is integer-cent cash − bills − tax − cushion", async ({ page }) => {
  await page.goto("/");
  await page.locator("#calculator > summary").click();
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

test("cash planning is optional and retains input when the calculator closes", async ({ page }) => {
  await page.goto("/");
  const toggle = page.locator("#calculator > summary");
  const cash = page.getByLabel("Cash in checking and savings");
  await expect(toggle).toHaveText("How much is safe to spend?");
  await expect(cash).toBeHidden();
  await toggle.click();
  await cash.fill("8765");
  await cash.blur();
  await toggle.click();
  await expect(cash).toBeHidden();
  await toggle.click();
  await expect(cash).toHaveValue("8,765");
});

test("desktop landing stays within its height budget", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const path of ["/", "/zh"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    // 2026-12-02: the scroll story is three viewports by design (one per act). It is measured on its own, held
    // to exactly three screens, and left out of the budget so this check still catches growth everywhere else.
    await page.getByTestId("landing-scene").locator(".ps-scene").waitFor({ state: "attached" });
    const scene = await page.evaluate(() => document.querySelector(".ps-scene")!.getBoundingClientRect().height);
    expect(scene).toBeLessThanOrEqual(3 * 900 + 1);
    const h = await page.evaluate(() => document.documentElement.scrollHeight) - scene;
    // The ceiling follows the page's sections: the owner asked for the Ask demo back, and that section is
    // 615px at this width, taking "/" from 3,627 to 4,242. Re-based so this check keeps catching growth
    // instead of failing on the section we deliberately added.
    // 2026-12-02: the Ask demo is a full-bleed lit stage again (744px) and the hero card lists all six accounts
    // instead of one safe-to-spend figure; "/" measured 4,588. Re-based with the same small margin.
    expect(h, `${path} is ${h}px tall`).toBeLessThanOrEqual(4650);
  }
});

test("nothing on the landing page waits for a scroll to appear", async ({ page }) => {
  await page.goto("/");
  await page.waitForTimeout(400);
  const hidden = await page.evaluate(() => Array.from(document.querySelectorAll("main section, main section > div > *"))
    .filter((e) => !e.closest("[aria-hidden=\"true\"]") && (Number(getComputedStyle(e).opacity) < 0.99 || e.classList.contains("reveal")))
    .map((e) => e.outerHTML.slice(0, 80)));
  expect(hidden).toEqual([]);
  // Visitors can read the example before interacting with the page.
  await expect(page.getByTestId("bank-preview").getByText("Maple Market", { exact: false })).toBeVisible();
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
  await expect(page).toHaveTitle("Plainsight · All your money, in one place");
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", "Plainsight · All your money, in one place");
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /\/og\.png$/);
  const png = await page.request.get("/og.png");
  expect(png.ok()).toBeTruthy();
  const buf = await png.body();
  // PNG header: width and height are big-endian at bytes 16 and 20.
  expect([buf.readUInt32BE(16), buf.readUInt32BE(20)]).toEqual([1200, 630]);
});
