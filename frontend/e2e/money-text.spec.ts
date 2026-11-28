import { expect, test } from "@playwright/test";

// ADR-013: format.ts is the one place cents become text. A Canadian household reads "C$" on every screen (the
// browser's own currency style would print "CA$"), including the animated net-worth digits.
test("Canadian dollars read C$ everywhere, animated digits included", async ({ page }) => {
  await page.goto("/?demo=priya&tab=money");
  const figure = page.getByTestId("networth-figure");
  await expect(figure).toBeVisible({ timeout: 15_000 });
  await expect(figure.locator(".sr-only")).toContainText("C$");
  await page.waitForTimeout(800);                                                   // let the digits settle
  const animated = await page.evaluate(() => [...document.querySelectorAll("number-flow-react")]
    .map((n) => [...(n.shadowRoot?.childNodes ?? [])].filter((c) => c.nodeName !== "STYLE").map((c) => c.textContent).join(""))
    .join(" | "));
  expect(animated).toContain("C$");
  expect(animated).not.toContain("CA$");
  expect(await page.locator("body").innerText()).not.toContain("CA$");
});
