import { test, expect } from "@playwright/test";
import { virtualAuthenticator } from "./fresh";

/** The demo's reveal moment is the conversion moment: the number lands, the next step is right there.
 *  A member never sees it — they're already converted. */
test("the demo reveal offers linking your own bank; the signup dialog opens", async ({ page }) => {
  await page.goto("/");
  await page.getByText(/Maya/).first().click();
  await expect(page.getByTestId("reveal-position")).toBeVisible({ timeout: 20_000 });
  const cta = page.getByRole("button", { name: "Link my bank and see my own number" });
  await expect(cta).toBeVisible();
  await cta.click();
  await expect(page.getByText(/Create account with a passkey/)).toBeVisible({ timeout: 8_000 });
});

test("the reveal still leads with today: the primary button is See today", async ({ page }) => {
  await page.goto("/");
  await page.getByText(/Maya/).first().click();
  await expect(page.getByTestId("reveal-position")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "See today" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Total net position" })).toBeVisible({ timeout: 10_000 });
});

test("connecting a bank narrates the wait instead of showing a bare spinner", async ({ page }) => {
  await virtualAuthenticator(page);
  await page.goto("http://localhost:8765/?demo=maya");
  await page.getByRole("button", { name: /Create a free account|Sign up/ }).first().click();
  await page.getByPlaceholder("First name").fill("Narrate");
  await page.getByRole("button", { name: "Create account with a passkey" }).click();
  await expect(page.getByText(/your account is ready/)).toBeVisible({ timeout: 20_000 });

  // A fake Plaid Link that succeeds instantly: the app's own connect pipeline runs for real,
  // with the server's connect endpoint held back so the narration has time to appear.
  await page.route("**/api/plaid/status", (r) => r.fulfill({ json: { enabled: true, env: "sandbox", sandbox_banks: [] } }));
  await page.route("**/api/plaid/link_token", (r) => r.fulfill({ json: { link_token: "link-sandbox-fake" } }));
  await page.route("https://cdn.plaid.com/**", (route) => route.fulfill({
    contentType: "application/javascript",
    body: "window.Plaid={create(o){setTimeout(()=>o.onSuccess('public-sandbox-fake',{institution:{name:'Test Bank'}}),50);return{destroy(){},open(){this.open=()=>{};}, };}};",
  }));
  await page.route("**/api/me/connect", async (route) => {
    await new Promise((r) => setTimeout(r, 6_000));
    await route.fulfill({ status: 500, contentType: "application/json",
      body: JSON.stringify({ error: { code: "test_halt", message: "halted for the test", details: [] } }) });
  });

  await page.reload();
  // the demo keeps showing after signup by design: switch back to the landing, where the connect CTA lives
  await page.getByRole("button", { name: "Switch" }).click();
  await page.getByRole("button", { name: /Link my first bank|Connect your bank/ }).first().click();
  await expect(page.getByTestId("connect-progress")).toBeVisible({ timeout: 8_000 });
  const progress = page.getByTestId("connect-progress");
  await expect(progress).toContainText("Connecting Test Bank");
  await expect(progress).toContainText("Keep this page open");
  await expect(progress).toContainText("as transaction history arrives");
});

test("the Plus dead end offers a way in instead of a wall", async ({ page }) => {
  await virtualAuthenticator(page);
  // visitors: the coming-soon card invites them to hear when it opens — the launch list's front door
  await page.goto("http://localhost:8765/");
  const tellme = page.getByTestId("pricing-tellme");
  await tellme.scrollIntoViewIfNeeded();
  await expect(tellme).toBeVisible();
  await tellme.click();
  await page.getByPlaceholder("First name").fill("Pricing");
  await page.getByRole("button", {name:"Create account with a passkey"}).click();
  await expect(page.getByTestId("onboarding-plus-noted")).toBeVisible();
  expect(await page.evaluate(async () => (await (await fetch("/api/me/overview")).json()).prefs.plus_interest)).toBe(true);
});

test("a signed-in member can leave their name for the Plus launch", async ({ page }) => {
  await virtualAuthenticator(page);
  await page.goto("http://localhost:8765/?demo=maya");
  await page.getByRole("button", { name: /Create a free account|Sign up/ }).first().click();
  await page.getByPlaceholder("First name").fill("Launch");
  await page.getByRole("button", { name: "Create account with a passkey" }).click();
  await expect(page.getByText(/your account is ready/)).toBeVisible({ timeout: 20_000 });
  // signed up from the demo, so the demo is the show; switching reveals the member's own onboarding
  await page.getByRole("button", { name: "Switch" }).click();
  const btn = page.getByTestId("onboarding-plus-tellme");
  await btn.click();
  await expect(page.getByTestId("onboarding-plus-noted")).toBeVisible({ timeout: 8_000 });
  // and the flag really reached the server, not just the optimistic UI
  const flagged = await page.evaluate(async () => {
    const o = await (await fetch("/api/me/overview")).json();
    return o?.prefs?.plus_interest === true;
  });
  expect(flagged).toBe(true);
});
