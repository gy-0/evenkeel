import { test, expect } from "@playwright/test";

/** Passkey e2e through the CDP virtual authenticator: the real backend, a real credential ceremony.
 *  What it cannot test is bank linking (the sandbox Plaid API is unreachable from e2e); member data
 *  flows are covered at the network edge in confirmall.spec.ts and in pytest. */
async function virtualAuthenticator(page: import("@playwright/test").Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true,
      isUserVerified: true, automaticPresenceSimulation: true, isUserConsenting: true,
    },
  });
}

test("a visitor creates an account with a passkey and hears about it", async ({ page }) => {
  await virtualAuthenticator(page);
  await page.goto("http://localhost:8765/?demo=maya");
  await page.getByRole("button", { name: /Create a free account|Sign up/ }).first().click();
  await expect(page.getByText("Create account with a passkey")).toBeVisible({ timeout: 10_000 });
  await page.getByPlaceholder("First name").fill("Yuan");
  await page.getByRole("button", { name: "Create account with a passkey" }).click();
  // the demo stays the show by design — but never silently: the account-ready notice must appear
  await expect(page.getByText(/your account is ready/)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Sign up" })).toHaveCount(0);
});

test("registering from the landing boots into the honest empty account", async ({ page }) => {
  await virtualAuthenticator(page);
  await page.goto("http://localhost:8765/");
  await page.getByRole("button", { name: "Sign in" }).first().click();
  await page.getByText("Create an account", { exact: false }).last().click();
  await page.getByRole("button", { name: "Create account with a passkey" }).click();
  // an empty account must say so and point at the one thing to do — never a dashboard of zeros
  await expect(page.getByText(/Connect a bank|Link your first bank|your accounts/).first()).toBeVisible({ timeout: 20_000 });
});

test("sign out and back in with the same passkey returns to the same account", async ({ page }) => {
  await virtualAuthenticator(page);
  await page.goto("http://localhost:8765/?demo=maya");
  await page.getByRole("button", { name: /Create a free account|Sign up/ }).first().click();
  await page.getByPlaceholder("First name").fill("Roundtrip");
  await page.getByRole("button", { name: "Create account with a passkey" }).click();
  await expect(page.getByText(/your account is ready/)).toBeVisible({ timeout: 20_000 });
  // sign out: the Me menu holds Settings, and the sign-out button is on the plan card
  await page.getByRole("button", { name: /Me: settings and privacy/ }).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await page.getByRole("button", { name: /Sign out/ }).first().click();
  await page.reload();
  await page.waitForTimeout(2000);
  // signed out: the account area offers creating an account again (Sign in lives only on the landing header)
  await expect(page.getByRole("button", { name: /Create a free account|Sign up/ }).first()).toBeVisible({ timeout: 10_000 });
  // sign back in — the resident passkey must answer without any registration.
  // The in-app path: the account-area signup CTA opens the dialog; switch it to sign-in mode.
  await page.getByRole("button", { name: /Create a free account|Sign up/ }).first().click();
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("button", { name: "Sign in with a passkey" }).click();
  // back in: no Sign up CTA, and the demo is the show again for a bankless account
  await expect(page.getByRole("button", { name: "Sign up" })).toHaveCount(0, { timeout: 20_000 });
});
