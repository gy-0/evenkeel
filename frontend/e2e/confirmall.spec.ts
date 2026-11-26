import { test, expect, type Page, request as pwrequest } from "@playwright/test";

/** The member bulk-confirm flow, with the account endpoints faked at the network edge.
 *  Backend member roundtrips are covered in pytest; here the contract is the UI's:
 *  banner ↔ corrections flag, one edit per deposit, banner gone when everything is answered. */
async function fakeMember(page: Page, overview: object, edited: string[][]) {
  const applied: Record<string, boolean> = {};   // the server remembers every edit; the fake must too
  const member = { id: "u1", name: "Test member", plan: "free", plan_until: null, created_at: 1,
    limits: { banks: 2, days: 90, asks: 10 }, asks_used: 0, banks: 1, synced_at: 1 };
  await page.route("**/api/me/overview", (route) => {
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ...overview, source: { kind: 'account' }, member, corrections: true }) });
  });
  await page.route("**/api/me/prefs", (route) => {
    const body = route.request().postDataJSON();
    if (body?.edit?.income !== undefined) { edited.push([body.edit.id, String(body.edit.income)]); applied[body.edit.id] = body.edit.income; }
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ...overview, source: { kind: 'account' }, member, corrections: true,
      // after a confirm-all the server applies the edits: the unreviewed ones now carry the override
      transactions: (() => {
        const txs = (overview as { transactions: { id: string; income_override?: boolean }[] }).transactions.map((t) =>
          t.id in applied ? { ...t, income_override: applied[t.id], income: applied[t.id] } : t);
        return txs;
      })() }) });
  });
  await page.addInitScript(() => {
    localStorage.setItem("plainsight.member", "1");
  });
  // the session itself: fetchMe() is what decides the member boot path
  await page.route((url) => url.pathname === "/api/me", (route) => {
      route.fulfill({ status: 200, contentType: "application/json",
      body: JSON.stringify({ user: { id: "u1", name: "Test member", plan: "free", plan_until: null, created_at: 1 }, accounts_enabled: true }) });
  });
}

/** The real Maya overview, restaged as a member's: unreviewed INCOME positives become the deposits to confirm. */
async function memberOverview() {
  const api = await pwrequest.newContext();
  const r = await api.post("http://localhost:8765/api/overview", { data: { source: "demo", persona_id: "maya" } });
  const o = await r.json();
  await api.dispose();
  // members' rows carry no bank-side "income" answers yet — the member answers them
  const seen: string[] = [];
  for (const t of o.transactions) {
    delete t.income; delete t.income_override;
    if (t.amount_cents >= 2_000 && t.category === "INCOME" && !t.pending && seen.length < 12) seen.push(t.id);
  }
  // all the others already answered (income true), so exactly `seen.length` deposits are unreviewed
  for (const t of o.transactions) if (!seen.includes(t.id) && t.amount_cents > 0) t.income_override = t.category === "INCOME";
  return { o, unreviewedIds: seen.slice(0, 2) };
}

test("confirm-all confirms exactly the unreviewed deposits and the banner clears", async ({ page }) => {
  const edited: string[][] = [];
  const { o } = await memberOverview();
  // stage: every deposit unreviewed except the first two, which we leave for the button
  const ids = o.transactions.filter((t: { amount_cents: number; category: string; pending: boolean; income_override?: boolean }) =>
    t.amount_cents >= 2_000 && t.category === "INCOME" && !t.pending && t.income_override === undefined).slice(0, 2).map((t: { id: string }) => t.id);
  for (const t of o.transactions) {
    if (t.amount_cents >= 2_000 && t.category === "INCOME" && !t.pending && t.income_override === undefined && !ids.includes(t.id)) t.income_override = true;
  }
  expect(ids.length).toBe(2);
  await fakeMember(page, o, edited);
  await page.goto("/?tab=money&view=transactions");
  await page.getByText("Transactions").first().waitFor({ timeout: 15_000 });
  await page.getByRole("button", { name: "Income", exact: true }).click();
  const banner = page.getByText(/deposits are waiting for your answer/);
  await page.screenshot({ path: '/tmp/plainsight-qa/audit/confirmall-probe.png', fullPage: false });
  await expect(banner).toBeVisible();
  await expect(banner).toContainText("2 deposits");
  await page.getByRole("button", { name: "They're all income" }).click();
  await expect.poll(() => edited.length, { timeout: 8_000 }).toBe(2);
  expect(edited.map((e) => e[0]).sort()).toEqual(ids.sort());
  expect(edited.every((e) => e[1] === "true")).toBeTruthy();
  await expect(page.getByText(/waiting for your answer/)).toHaveCount(0);
});

test("no banner appears in the spending view even with unreviewed deposits", async ({ page }) => {
  const { o } = await memberOverview();
  await fakeMember(page, o, []);
  await page.goto("/?tab=money&view=transactions");
  await page.getByText("Transactions").first().waitFor({ timeout: 15_000 });
  await page.getByRole("button", { name: "Spending", exact: true }).click();
  await expect(page.getByText(/waiting for your answer/)).toHaveCount(0);
});

test("the demo never carries the banner: corrections is members-only", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money&view=transactions");
  await page.getByText("Transactions").first().waitFor({ timeout: 15_000 });
  await page.getByRole("button", { name: "Income", exact: true }).click();
  await page.waitForTimeout(500);
  expect(await page.getByText(/waiting for your answer/).count()).toBe(0);
});
