import { test, type Page } from "@playwright/test";

/** Every test in the file starts as a first-time visitor: no cookies, nothing remembered on the device. */
export function freshVisitor() {
  test.beforeEach(async ({ page }) => {
    await page.context().clearCookies();
    await page.addInitScript(() => { try { localStorage.clear(); } catch { /* ignore */ } });
  });
}

/** A resident passkey that answers every ceremony: the CDP virtual authenticator, the real backend, a real credential. */
export async function virtualAuthenticator(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true,
      isUserVerified: true, automaticPresenceSimulation: true, isUserConsenting: true,
    },
  });
}
