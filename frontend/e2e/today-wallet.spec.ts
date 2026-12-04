import { expect, test } from "@playwright/test";
import type { Overview } from "../src/api";

// Today's wallet (owner, 2026-12-03): each bank is a card you can swipe through, the biggest first. The card facing
// you carries the bank's total and each account's balance; tapping a waiting card brings it forward, tapping the
// card facing you opens that bank.
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const usd = (c: number) => (c < 0 ? "−" : "") + "$" + (Math.abs(c) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

test("the wallet shows each bank's own figures, swipes card by card, and opens the bank you tap", async ({ page }) => {
  const res = page.waitForResponse((r) => r.url().endsWith("/api/overview") && r.request().method() === "POST");
  await page.goto("/?demo=maya");
  const d = (await (await res).json()) as Overview;
  const wallet = page.getByTestId("bank-wallet");
  const cards = wallet.locator(".wallet-card");
  const banks = d.institutions.filter((i) => !i.duplicate && !i.error);
  await expect(cards).toHaveCount(banks.length);
  await expect(wallet.getByTestId("wallet-dots").getByRole("button")).toHaveCount(banks.length);

  // The front card is the bank with the biggest balance, and every figure on it is that bank's own ledger rows.
  const net = (id: string) => d.accounts.filter((a) => a.institution_id === id && a.group !== "other" && a.balance_cents !== null && a.currency === d.currency)
    .reduce((n, a) => n + (a.group === "credit" || a.group === "loans" ? -a.balance_cents! : a.balance_cents!), 0);
  const biggest = [...banks].sort((a, b) => Math.abs(net(b.id)) - Math.abs(net(a.id)))[0];
  const front = cards.first();
  await expect(front).toHaveAttribute("aria-current", "true");
  await expect(front).toHaveAttribute("data-bank", biggest.id);
  await expect(front).toContainText(usd(net(biggest.id)));
  const top = d.accounts.filter((a) => a.institution_id === biggest.id && a.group !== "other" && a.balance_cents !== null)
    .sort((a, b) => Math.abs(b.balance_cents!) - Math.abs(a.balance_cents!))[0];
  await expect(front).toContainText(usd(top.group === "credit" || top.group === "loans" ? -top.balance_cents! : top.balance_cents!));

  // A swipe moves one card: the next one comes forward and the dots follow.
  await wallet.locator(".wallet-track").evaluate((t) => t.scrollBy({ left: t.querySelector<HTMLElement>(".wallet-slot")!.offsetWidth, behavior: "instant" }));
  await expect(cards.nth(1)).toHaveAttribute("aria-current", "true");
  await expect(wallet.getByTestId("wallet-dots").getByRole("button").nth(1)).toHaveAttribute("aria-current", "true");

  // Tapping a waiting card brings it forward instead of opening it. A plain click event, as a finger's tap: Playwright's
  // click would first scroll the card into view, which brings it forward before the tap lands (a flaky "open").
  await cards.nth(2).dispatchEvent("click");
  await expect(cards.nth(2)).toHaveAttribute("aria-current", "true");
  await expect(page).not.toHaveURL(/view=accounts/);

  // Tapping the card facing you opens that bank.
  const id = await cards.nth(2).getAttribute("data-bank");
  await cards.nth(2).click();
  await expect(page).toHaveURL(/tab=money&view=accounts/);
  expect(id).toBeTruthy();
});

test("on a short phone the wallet card shrinks so the pass still ends above the tab bar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await page.goto("/?demo=maya");
  const card = (await page.locator(".wallet-card").first().boundingBox())!;
  const pass = (await page.getByTestId("pass-card").boundingBox())!;
  const bar = (await page.getByRole("navigation", { name: "Sections" }).last().boundingBox())!;
  expect(card.width).toBeLessThan(260);
  expect(card.width).toBeGreaterThanOrEqual(160);
  expect(pass.y + pass.height).toBeLessThanOrEqual(bar.y + 1);
});

test("on a desktop the arrows step through the wallet", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto("/?demo=maya");
  const wallet = page.getByTestId("bank-wallet"), cards = wallet.locator(".wallet-card");
  await expect(wallet.getByRole("button", { name: "Previous card" })).toBeDisabled();
  await wallet.getByRole("button", { name: "Next card" }).click();
  await expect(cards.nth(1)).toHaveAttribute("aria-current", "true");
  await wallet.getByRole("button", { name: "Previous card" }).click();
  await expect(cards.nth(0)).toHaveAttribute("aria-current", "true");
});
