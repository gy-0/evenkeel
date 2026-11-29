import { expect, test, type Page } from "@playwright/test";

async function openExport(page: Page, saved = () => false, plan = "free") {
  const data = await (await page.request.post("/api/overview", { data: { source: "demo", persona_id: "maya" } })).json();
  const member = { id: "fixture", name: "Fixture", plan, banks: 1, limits: { days: 90, banks: 2, asks: 10 } };
  await page.route(u => u.pathname === "/api/me", r => r.fulfill({ json: { user: member, accounts_enabled: true } }));
  await page.route("**/api/me/overview", r => r.fulfill({ json: { ...data, source: { kind: "account" }, member, prefs: { ...data.prefs, plus_interest: saved() } } }));
  await page.route("**/api/me/month-close?*", r => {
    const month = new URL(r.request().url()).searchParams.get("month");
    return r.fulfill({ json: { source: "member", month, available_months: [month], coverage: { stale_banks: [], missing_banks: [] }, currencies: [], rows: [] } });
  });
  await page.goto("/?tab=money/months#close");
  const studio = page.getByTestId("monthly-close");
  await studio.getByRole("button", { name: "Export", exact: true }).click();
  return studio;
}

test("an entitled member goes straight to the ZIP without a price prompt", async ({ page }) => {
  let checkouts = 0;
  await page.route("**/api/billing/checkout", r => { checkouts++; return r.abort(); });
  await page.route("**/api/me/month-close/export?*", r => r.fulfill({ contentType: "application/zip", body: Buffer.from("PK\x05\x06" + "\0".repeat(18)) }));
  const studio = await openExport(page, () => false, "plus");
  const downloaded = page.waitForEvent("download");
  await studio.getByRole("button", { name: "Download close ZIP" }).click();
  expect((await downloaded).suggestedFilename()).toMatch(/^month-close-\d{4}-\d{2}\.zip$/);
  await expect(studio.getByRole("region", { name: "Export options" })).toHaveCount(0);
  expect(checkouts).toBe(0);
});

for (const interval of ["month", "year"]) test(`checkout uses the chosen ${interval} and server price`, async ({ page }) => {
  const choices: unknown[] = [];
  await page.route("**/api/billing/status", r => r.fulfill({ json: { enabled: true, prices: { month: 925, year: 8350 } } }));
  await page.route("**/api/billing/checkout", r => {
    choices.push(r.request().postDataJSON());
    return r.fulfill({ json: { url: "/fixture-checkout" } });
  });
  await page.route("**/fixture-checkout", r => r.fulfill({ contentType: "text/html", body: "Synthetic checkout" }));
  const studio = await openExport(page);
  const monthly = studio.getByRole("button", { name: "USD $9.25 per month" });
  const annual = studio.getByRole("button", { name: "USD $83.50 per year" });
  await expect(monthly).toBeVisible(); await expect(annual).toBeVisible();
  expect(choices).toEqual([]);
  await (interval === "month" ? monthly : annual).click();
  await expect(page).toHaveURL(/fixture-checkout$/);
  expect(choices).toEqual([{ interval }]);
});

test("unavailable checkout: retry the status read, save interest explicitly, or use free CSV", async ({ page }) => {
  let available = false, saved = false, saves = 0, checkouts = 0;
  await page.route("**/api/billing/status", r => available ? r.fulfill({ json: { enabled: false } }) : r.abort());
  await page.route("**/api/billing/checkout", r => { checkouts++; return r.abort(); });
  await page.route("**/api/me/prefs", r => {
    expect(r.request().postDataJSON()).toEqual({ plus_interest: true });
    if (++saves === 1) return r.abort();
    saved = true;
    return r.fulfill({ json: { prefs: { plus_interest: true } } });
  });
  const studio = await openExport(page, () => saved);
  await expect(studio.getByRole("alert")).toContainText("Couldn’t load");
  await expect(studio.getByRole("link", { name: /free CSV/ })).toBeVisible();
  available = true;
  await studio.getByRole("button", { name: "Try again" }).click();
  await expect(studio.getByText("Plus isn’t on sale yet.")).toBeVisible();
  expect(saves).toBe(0);
  const interest = studio.getByRole("button", { name: "Register interest in Plus" });
  await interest.click();
  await expect(studio.getByRole("alert")).toContainText("Couldn’t confirm");
  const confirmed = studio.getByText("Your interest in Plus is saved on your account.");
  await expect(confirmed).toHaveCount(0);
  await interest.click();
  await expect(confirmed).toBeVisible();
  await page.reload();
  await studio.getByRole("button", { name: "Export", exact: true }).click();
  await expect(confirmed).toBeVisible();
  await studio.getByRole("link", { name: /free CSV/ }).click();
  await expect(page.getByRole("button", { name: "Export CSV", exact: true })).toBeVisible();
  expect(checkouts).toBe(0);
  expect(saves).toBe(2);
});
