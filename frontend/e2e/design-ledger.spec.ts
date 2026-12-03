import { expect, test, type Page } from '@playwright/test';
import type { Overview } from '../src/api';

test.afterEach(async ({ page }) => {
  // Drain in-flight route handlers before teardown: context.close() disposes route.fetch()
  // response bodies first, and a handler still reading response.json() would then crash with
  // "Response has been disposed". See close-revisit.spec.ts for the full anatomy of that race.
  await page.unrouteAll({ behavior: "wait" });
});

async function sample(page: Page, patch: (d: Overview) => void) {
  await page.route('**/api/overview', async route => {
    const response = await route.fetch();
    const d: Overview = await response.json();
    patch(d);
    await route.fulfill({ response, json: d });
  });
  await page.goto('/?demo=maya');
}

test('bank timing uses the oldest successful sync and leads to the bank list by keyboard', async ({page}) => {
  await sample(page, d => {
    d.source = {kind:'account'};
    d.institutions.forEach((i,n) => { i.synced_at = Date.UTC(2025,n ? 4 : 0,15,12)/1000; });
  });
  const timing = page.getByTestId('bank-timing');
  await expect(timing).toContainText(/Oldest bank sync: Jan/);
  await timing.getByRole('link').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('home-institutions')).toBeFocused();
});

test('the keyboard moves from all activity to the first ledger entry and opens that transaction', async ({page}) => {
  await sample(page, d => {d.transactions.forEach((t,n) => { t.display_name = 'Counter receipt '+n; });});
  const recent = page.getByTestId('home-recent');
  await recent.getByRole('button',{name:'All activity'}).focus();
  await page.keyboard.press('Tab');
  const target = recent.locator('li button').first();
  await expect(target).toBeFocused();
  expect(await target.evaluate(el => el.matches(':focus-visible'))).toBe(true);
  const name = (await target.innerText()).match(/Counter receipt [0-9]+/)![0];
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toContainText(name);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
});

test.describe('375px Chinese ledger', () => {
  test.use({viewport:{width:375,height:812},hasTouch:true,reducedMotion:'reduce'});
  test('stale balances stay separate by currency; the latest transaction is tappable on the first screen', async ({page}) => {
    await page.addInitScript(() => localStorage.setItem('plainsight.lang','zh'));
    await sample(page, d => {
      d.source = {kind:'account'};
      const bank = d.institutions[0];
      d.institutions[1].stale = {code:'test'};
      bank.name = 'NorthCoastCommunityFinancialCooperative'.repeat(3);
      d.accounts = [
        {...d.accounts[0],group:'cash',currency:'USD',balance_cents:-12345,institution_id:bank.id},
        {...d.accounts[1],group:'cash',currency:'CAD',balance_cents:0,institution_id:bank.id},
        {...d.accounts[2],group:'cash',currency:'USD',balance_cents:null,institution_id:bank.id},
      ];
      d.net_worth.net_cents = -12345;
    });
    await expect(page.getByTestId('bank-timing')).toContainText('1 家机构未能更新');
    await expect(page.getByTestId('position-amount')).toHaveText('−$123.45');
    const bank = page.getByTestId('home-institutions').locator('li').first();
    for (const fragment of ['−$123.45','USD 净额','C$0','CAD 净额','仅计入 2 个']) await expect(bank).toContainText(fragment);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // Today is one screen (owner, 2026-12-03): the newest transaction rides on the pass's stub, above the fold;
    // the full list follows below it.
    const row = page.getByTestId('home-recent').locator('li button').first();
    await expect(row).toHaveCSS('transition-duration','0s');
    const name = await row.locator('span.truncate').first().innerText();
    const latest = page.getByTestId('pass-latest');
    await expect(latest).toBeInViewport({ratio:1});
    await expect(latest).toContainText(name);
    await latest.tap();
    await expect(page.getByRole('dialog')).toContainText(name);
  });
});
