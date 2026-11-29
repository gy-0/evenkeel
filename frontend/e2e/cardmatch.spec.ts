import { test, expect } from "@playwright/test";

/** The public card matcher: anyone can use it, no account, and the estimate leads toward the real thing. */

test("the matcher answers in dollars with the catalogue's real cards", async ({ page }) => {
  await page.goto("/cards");
  await expect(page.getByRole("heading", { name: /Which credit card fits/ })).toBeVisible();
  await page.getByTestId("match-run").click();
  await expect(page.getByTestId("match-results")).toBeVisible({ timeout: 10_000 });
  // the first-year best card shows a cents-exact figure the server computed
  await expect(page.getByText(/first-year net value/)).toBeVisible();
  await expect(page.getByTestId("match-foregone")).toBeVisible();
  // and the conversion moment: the estimate points at the real answer
  await expect(page.getByTestId("match-cta")).toBeVisible();
});

test("the canada toggle answers with canadian cards", async ({ page }) => {
  await page.goto("/cards");
  await page.getByRole("button", { name: "Canada" }).click();
  await page.getByTestId("match-run").click();
  await expect(page.getByTestId("match-results")).toBeVisible({ timeout: 10_000 });
  // no US-only card appears in a Canadian answer
  await expect(page.getByText("Citi Double Cash")).toHaveCount(0);
});

test("the page speaks chinese at /zh/cards", async ({ page }) => {
  await page.goto("/zh/cards");
  await expect(page.getByRole("heading", { name: /你的消费，配哪张信用卡/ })).toBeVisible();
  await page.getByTestId("match-run").click();
  await expect(page.getByTestId("match-results")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(/第一年净值/)).toBeVisible();
});

test("no horizontal overflow on a phone, with results rendered, in both languages", async ({ browser, baseURL }) => {
  // Regression: field hints and the price column stretched both grid tracks past a 390px phone.
  // Guard it in both languages because Chinese hints are wider than English ones.
  for (const path of ["/cards?c=us&g=400&d=350&o=1400", "/zh/cards?c=us&g=400&d=350&o=1400"]) {
    const ctx = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    await page.goto(path);
    await expect(page.getByTestId("match-results")).toBeVisible({ timeout: 10_000 });
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width, `horizontal overflow at ${path}`).toBeLessThanOrEqual(392);
    // and the hints keep all their words: nothing truncated away
    const hidden = await page.evaluate(() => {
      const labels = Array.from(document.querySelectorAll("label span"));
      return labels.filter((el) => el.scrollWidth > el.clientWidth + 2 && !el.closest("input")).length;
    });
    expect(hidden, `clipped label text at ${path}`).toBe(0);
    await ctx.close();
  }
});

test("a visitor carrying a balance meets the card that stops the interest", async ({ page }) => {
  // The owner law, on the public surface: nobody in debt is told to wait — they are shown a card
  // they can apply for today, with the savings figure the server computed.
  await page.goto("/cards?c=us&g=400&d=200&o=900&b=4000");
  await expect(page.getByTestId("match-results")).toBeVisible({ timeout: 10_000 });
  const bt = page.getByTestId("match-bt-pick");
  await expect(bt).toBeVisible();
  await expect(bt.getByText(/First, stop the interest/)).toBeVisible();
  await expect(bt.getByText(/of interest saved/)).toBeVisible();
  // and the apply button is right there — the click the business exists for
  await expect(bt.getByTestId("apply-match-bt")).toBeVisible();
  // the reward picks still follow, for new spending paid in full
  await expect(page.getByTestId("match-foregone")).toBeVisible();
});

test("without a balance there is no balance-transfer pitch", async ({ page }) => {
  await page.goto("/cards?c=us&g=400&d=200&o=900");
  await expect(page.getByTestId("match-results")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("match-bt-pick")).toHaveCount(0);
});

test("the balance rides the shared link", async ({ page }) => {
  await page.goto("/cards");
  await page.getByTestId("match-balance").fill("3000");
  await page.getByTestId("match-run").click();
  await expect(page.getByTestId("match-bt-pick")).toBeVisible({ timeout: 10_000 });
  expect(page.url()).toContain("b=3000");
});

test("a visitor with a short credit file meets the cards that will say yes", async ({ page }) => {
  // "Limited history" is exactly who needs the answer most — and often has no bank to link.
  // The matcher names the accessible cards with the issuer program's own terms.
  await page.goto("/cards?c=us&t=limited&g=500&o=800");
  await expect(page.getByTestId("newcomer-picks")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(/easiest yes/)).toBeVisible();
  await expect(page.getByTestId("newcomer-picks").getByText(/Secured/).first()).toBeVisible();
});

test("a strong file is never shown newcomer cards", async ({ page }) => {
  await page.goto("/cards?c=us&t=excellent&g=500&o=800");
  await expect(page.getByTestId("match-results")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("newcomer-picks")).toHaveCount(0);
});

test("a declared newcomer with a strong file still meets the starting cards", async ({ page }) => {
  // Newcomers often arrive with excellent credit history back home — none of it transfers.
  // Declaring it surfaces the cards whose programs actually take them.
  await page.goto("/cards?c=us&t=excellent&g=500&o=800");
  await page.getByTestId("match-newcomer").check();
  await page.getByTestId("match-run").click();
  await expect(page.getByTestId("newcomer-picks")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(/New to the US/)).toBeVisible();
});
