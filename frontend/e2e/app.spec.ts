import { expect, test } from "@playwright/test";

test("welcome screen offers the demo households", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Maya", { exact: false }).first()).toBeVisible();
});

test("demo household loads the overview and every tab renders", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?demo=maya");
  await expect(page.getByText("Net worth")).toBeVisible();
  await expect(page.locator(".hero-card .big")).toHaveText(/^\$[\d,]+$/);
  for (const tab of ["Accounts", "Activity", "Bills", "Paycheck", "Privacy", "Home"]) {
    await page.locator(".toptab", { hasText: tab }).click();
    await expect(page.locator(".toptab.on")).toHaveText(tab);
  }
  expect(errors).toEqual([]);
});

test("net worth chart has value and month axes", async ({ page }) => {
  await page.goto("/?demo=maya");
  const chart = page.locator(".nwchart");
  await expect(chart.locator("text.nw-axis", { hasText: /^\$\d+k$/ }).first()).toBeVisible();
  await expect(chart.locator("text.nw-axis", { hasText: /^Nov ’25$/ })).toBeVisible();
  await chart.locator("svg").hover({ position: { x: 120, y: 60 } });
  await expect(chart.locator(".nw-tip")).toContainText("$");
});

test("Ask holds a conversation: answers, follow-ups and history", async ({ page }) => {
  await page.goto("/?demo=maya");
  const ask = page.locator(".ask");
  await ask.getByRole("button", { name: "What am I paying for subscriptions?" }).click();
  await expect(ask.locator(".ask-turn.latest .ask-head")).toHaveText(/^\$[\d,.]+\/mo$/);

  await ask.getByLabel("Your question").fill("Can I afford $1,000,000?");
  await ask.getByLabel("Your question").press("Enter");
  await expect(ask.locator(".ask-turn")).toHaveCount(2);
  await expect(ask.locator(".ask-turn.latest .ask-head")).toHaveText("Not right now");
  await expect(ask.locator(".ask-collapsed")).toHaveCount(1);

  const next = ask.locator(".chips .chip").first();
  const followUp = await next.textContent();
  await next.click();
  await expect(ask.locator(".ask-turn")).toHaveCount(3);
  await expect(ask.locator(".ask-turn.latest .ask-q")).toHaveText(followUp!);
  await expect(ask.locator(".ask-turn.latest .ask-a p").first()).not.toBeEmpty();

  await ask.getByLabel("Your question").press("ArrowUp");
  await expect(ask.getByLabel("Your question")).toHaveValue(followUp!);

  await ask.locator(".ask-turn.latest").getByText("How this was worked out").click();
  await expect(ask.locator(".ask-turn.latest").getByText("no AI was used")).toBeVisible();
  await ask.getByRole("button", { name: "New conversation" }).click();
  await expect(ask.locator(".ask-turn")).toHaveCount(0);
});

test("Ask points to examples when it can't help", async ({ page }) => {
  await page.goto("/?demo=diego");
  const ask = page.locator(".ask");
  await ask.getByLabel("Your question").fill("what's the weather tomorrow");
  await ask.getByLabel("Your question").press("Enter");
  await expect(ask.locator(".ask-turn.latest .ask-a p").first()).toContainText("I can answer questions");
  await expect(ask.locator(".chips .chip").first()).toBeVisible();
});

test("CSV import works end to end", async ({ page, request }) => {
  const csv = await (await request.get("/api/sample.csv")).text();
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name: "bank.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.getByText("Net worth")).toBeVisible();
});
