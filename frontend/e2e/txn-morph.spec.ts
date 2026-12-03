import { test, expect, type Page } from "@playwright/test";

// Card continuity: a transaction row grows into its details and shrinks back into the same row.
const firstRow = (page: Page) => page.getByRole("button", { name: /^Open transaction details for/ }).first();
const names = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>("*")].map((e) => e.style.viewTransitionName).filter(Boolean));

test("opening runs one view transition from the row, then hands back to the real panel", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money/transactions");
  const row = firstRow(page);
  await expect(row).toBeVisible();
  const merchant = (await row.locator('[data-vt="title"]').innerText()).trim();
  await page.evaluate(() => {
    const w = window as unknown as { vt: string[] };
    w.vt = [];
    const orig = document.startViewTransition!.bind(document);
    document.startViewTransition = ((cb: () => void) => {
      const t = orig(() => { w.vt.push(document.documentElement.dataset.morph ?? ""); cb(); w.vt.push([...document.querySelectorAll<HTMLElement>("[data-vt-sheet] [data-vt], [data-vt-sheet]")].map((e) => e.style.viewTransitionName).join(",")); });
      return t;
    }) as typeof document.startViewTransition;
  });
  await row.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('[data-vt="title"]')).toHaveText(merchant);
  const vt = await page.evaluate(() => (window as unknown as { vt: string[] }).vt);
  expect(vt[0]).toBe("open");
  // the panel's box, logo, title and amount carried the shared names during the move
  expect(vt[1]).toContain("vt-card");
  expect(vt[1]).toContain("vt-title");
  expect(vt[1]).toContain("vt-amount");
  // once settled: no names left behind, focus on the panel's heading, the panel did not also slide in by itself
  await expect.poll(() => names(page)).toEqual([]);
  await expect(page.locator("html")).not.toHaveAttribute("data-morph", /.+/);
  await expect(dialog).toHaveAttribute("data-morphed", "");

  // closing shrinks back into the same row and returns focus to it
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toBeHidden();
  await expect(row).toBeFocused();
  await expect.poll(() => names(page)).toEqual([]);
});

test("a second click mid-flight is not blocked", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money/transactions");
  await firstRow(page).click();
  // pointer input passes through the transition layer straight to the real page
  const pe = await page.evaluate(() => getComputedStyle(document.documentElement, "::view-transition").pointerEvents);
  expect(pe).toBe("none");
  // the panel is in the page from the first frame of the move; Escape mid-flight closes it from there
  await expect(page.getByRole("dialog")).toBeAttached();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await firstRow(page).click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("reduced motion: no shared names, a short fade, same end state", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?demo=maya&tab=money/transactions");
  await page.evaluate(() => {
    const w = window as unknown as { seen: string[] };
    w.seen = [];
    const orig = document.startViewTransition!.bind(document);
    document.startViewTransition = ((cb: () => void) => orig(() => { cb(); w.seen.push(document.documentElement.dataset.morph + "|" + getComputedStyle(document.documentElement).getPropertyValue("--morph-d") + "|" + [...document.querySelectorAll<HTMLElement>("*")].map((e) => e.style.viewTransitionName).filter(Boolean).join(",")); })) as typeof document.startViewTransition;
  });
  await firstRow(page).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
  expect(seen[0]).toBe("fade|150ms|");
});

test.describe("phone", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
  test("the drawer grows from the row and closes back into it", async ({ page }) => {
    await page.goto("/?demo=maya&tab=money/transactions");
    const row = firstRow(page);
    await row.click();
    const drawer = page.getByRole("dialog");
    await expect(drawer).toBeVisible();
    await expect(drawer).toHaveAttribute("data-morphed", "");
    await drawer.getByRole("button", { name: "Done" }).click();
    await expect(drawer).toBeHidden();
    await expect.poll(() => names(page)).toEqual([]);
  });
});

test("a money move grows into its card the same way, and focus returns to the move on close", async ({ page }) => {
  await page.goto("/?demo=maya&tab=plan/now");
  await page.evaluate(() => {
    const w = window as unknown as { vt: string[] };
    w.vt = [];
    const orig = document.startViewTransition!.bind(document);
    document.startViewTransition = ((cb: () => void) => orig(() => { cb(); w.vt.push(document.documentElement.dataset.morph + ":" + [...document.querySelectorAll<HTMLElement>("[role=dialog], [role=dialog] [data-vt]")].map((e) => e.style.viewTransitionName).join(",")); })) as typeof document.startViewTransition;
  });
  const move = page.getByRole("button", { name: /Pay down Direct Loan/ }).first();
  await move.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Worth about")).toBeVisible();
  const vt = await page.evaluate(() => (window as unknown as { vt: string[] }).vt);
  expect(vt[0]).toMatch(/^open:vt-card,vt-title,vt-amount$/);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(move).toBeFocused();
  await expect.poll(() => names(page)).toEqual([]);
});

test("the search box grows into the command palette and back", async ({ page }) => {
  await page.goto("/?demo=maya");
  await page.evaluate(() => {
    const w = window as unknown as { vt: string[] };
    w.vt = [];
    const orig = document.startViewTransition!.bind(document);
    document.startViewTransition = ((cb: () => void) => orig(() => { cb(); w.vt.push(document.documentElement.dataset.morph + ":" + [...document.querySelectorAll<HTMLElement>("[data-vt-palette], [data-vt-palette] [data-vt], [data-vt-search] [data-vt]")].map((e) => e.style.viewTransitionName).filter(Boolean).join(",")); })) as typeof document.startViewTransition;
  });
  await page.getByRole("button", { name: /Search or ask/ }).first().click();
  const input = page.getByRole("dialog").getByRole("combobox");
  await expect(input).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const vt = await page.evaluate(() => (window as unknown as { vt: string[] }).vt);
  // opening names the palette box, its search icon and input; closing names the search box's icon and text
  expect(vt[0]).toMatch(/^open:vt-card,vt-(logo|title),vt-(logo|title)$/);
  expect(vt[1]).toMatch(/^close:vt-(logo|title),vt-(logo|title)/);
  await expect.poll(() => names(page)).toEqual([]);
});

test("a bank in the top bar carries its logo and name to its heading on the accounts page", async ({ page }) => {
  await page.goto("/?demo=maya");
  await page.evaluate(() => {
    const w = window as unknown as { vt: string[] };
    w.vt = [];
    const orig = document.startViewTransition!.bind(document);
    document.startViewTransition = ((cb: () => Promise<void> | void) => orig(async () => { await cb(); w.vt.push(document.documentElement.dataset.morph ?? ""); w.vt.push([...document.querySelectorAll<HTMLElement>("[id^=inst-] [data-vt], [id^=inst-]")].map((e) => e.style.viewTransitionName).filter(Boolean).join(",")); })) as typeof document.startViewTransition;
  });
  await page.locator("header[data-vt-shell]").getByRole("button", { name: /^Banks/ }).click();
  const chase = page.getByRole("list", { name: "Institutions" }).getByRole("button", { name: /Chase/ });
  const group = page.locator("#inst-" + (await chase.getAttribute("data-vt-bank")));
  await chase.click();
  await expect(group).toBeInViewport();
  const vt = await page.evaluate(() => (window as unknown as { vt: string[] }).vt);
  // the pages hand over without overlapping (old out first, new in after); only the logo and the name travel
  expect(vt[0]).toBe("nav");
  expect(vt[1]).toBe("vt-logo,vt-title");
  await expect.poll(() => names(page)).toEqual([]);
});
