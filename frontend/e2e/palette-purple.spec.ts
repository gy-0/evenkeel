import { test, expect, type Page } from "@playwright/test";
import { toOklch } from "./color";

// Owner decision (2026-12-02): "I don't like this purple everywhere." The interface is ink on pure neutral
// surfaces; violet stays the brand (the logo mark and Ask) and nothing that is merely an action or a selection.

/** Every element whose computed text, background or border colour is a saturated violet (hue 265-310). */
async function violets(page: Page) {
  return page.evaluate(() => {
    const toOklch = (c: string): [number, number, number, number] | null => {
      let m = /oklch\(([\d.]+%?) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+%?))?\)/.exec(c);
      if (m) return [parseFloat(m[1]), Number(m[2]), Number(m[3]), m[4] ? parseFloat(m[4]) / (m[4].endsWith("%") ? 100 : 1) : 1];
      m = /oklab\(([\d.]+%?) (-?[\d.]+) (-?[\d.]+)(?: \/ ([\d.]+%?))?\)/.exec(c);
      if (m) { const a = Number(m[2]), b = Number(m[3]); return [parseFloat(m[1]), Math.hypot(a, b), (Math.atan2(b, a) * 180 / Math.PI + 360) % 360, m[4] ? parseFloat(m[4]) : 1]; }
      m = /rgba?\(([\d.]+),? ([\d.]+),? ([\d.]+)(?:,? \/? ?([\d.]+))?\)/.exec(c);
      if (!m) return null;
      const lin = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      const [r, g, bb] = [lin(+m[1]), lin(+m[2]), lin(+m[3])];
      const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * bb);
      const mm = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * bb);
      const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * bb);
      const a = 1.9779984951 * l - 2.428592205 * mm + 0.4505937099 * s, b = 0.0259040371 * l + 0.7827717662 * mm - 0.808675766 * s;
      return [0.2104542553 * l + 0.793617785 * mm - 0.0040720468 * s, Math.hypot(a, b), (Math.atan2(b, a) * 180 / Math.PI + 360) % 360, m[4] ? Number(m[4]) : 1];
    };
    const isViolet = (c: string) => { const o = toOklch(c); return !!o && o[3] > 0.15 && o[1] > 0.08 && o[2] >= 265 && o[2] <= 310; };
    const hits: string[] = [];
    for (const el of document.querySelectorAll("body *")) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      // the mark and the Ask orb are the brand; colours set inline come from data (a bank's own colour, a merchant monogram)
      if (el.closest(".brand-mark, .ai-orb, [style*='background'], [style*='color']")) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.opacity === "0") continue;
      const texty = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
      const paints = [cs.backgroundColor, cs.borderTopWidth !== "0px" ? cs.borderTopColor : "", texty ? cs.color : "", el instanceof SVGElement ? cs.fill : "", el instanceof SVGElement ? cs.stroke : ""];
      if (paints.some((c) => c && isViolet(c))) hits.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)}`);
    }
    return hits;
  });
}

const hueOf = (page: Page, sel: string) => page.locator(sel).first().evaluate((e) => getComputedStyle(e).backgroundColor);

test("primary buttons in the app are the airy blue, and nothing is violet any more", async ({ page }) => {
  // owner decision 2026-12-03: the airy blue direction; app actions turn blue, the violet stays the brand mark
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?demo=maya");
  const cta = page.locator('[data-slot=button][data-variant=default]').first();
  await expect(cta).toBeVisible();
  const [bg, ink, brand] = await Promise.all([
    cta.evaluate((e) => getComputedStyle(e).backgroundColor),
    page.evaluate(() => getComputedStyle(document.body).color),
    page.evaluate(() => { const el = document.createElement("i"); el.style.background = "var(--brand)"; document.body.append(el); const c = getComputedStyle(el).backgroundColor; el.remove(); return c; }),
  ]);
  const blue = toOklch(bg);
  expect(blue.c).toBeGreaterThan(0.12);                        // a real blue, not ink
  expect(Math.abs(blue.h - 260)).toBeLessThan(12);
  expect(bg).not.toBe(ink);
  // owner, 2026-12-03 ("那个紫紫的颜色…不太符合"): the brand left violet too and is the same airy blue family
  const b = toOklch(brand);
  expect(b.h >= 265 && b.h <= 310 && b.c > 0.08, brand).toBe(false);
  // the landing CTA follows: the same solid action blue, no violet gradient or glow
  await page.goto("/");
  const hero = await hueOf(page, ".brand-cta");
  expect(hero).toBe(bg);
  expect(await page.locator(".brand-cta").first().evaluate((e) => getComputedStyle(e).backgroundImage)).toBe("none");
});

for (const [name, url] of [["Today", "/?demo=maya"], ["Months", "/?demo=maya&tab=money/months"], ["Transactions", "/?demo=maya&tab=money/transactions"]] as const) {
  test(`${name}: violet appears only in the brand mark and Ask, never as interface colour`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(url);
    await page.waitForLoadState("networkidle");
    const hits = await violets(page);
    expect(hits, hits.join("\n")).toHaveLength(0);
    // the detector itself sees the brand violet when it is used as an interface colour
    await page.evaluate(() => { const b = document.createElement("button"); b.id = "violet-probe"; b.textContent = "probe"; document.body.prepend(b);
      const s = document.createElement("style"); s.textContent = "#violet-probe { background: oklch(0.55 0.2 290); color: white; }"; document.head.append(s); });
    expect(await violets(page)).toHaveLength(1);
  });
}

test("phone: the selected tab is an ink pill, not a violet one", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/?demo=maya");
  const nav = page.getByRole("navigation", { name: "Sections" }).last();
  await expect(nav).toBeVisible();
  expect(await violets(page)).toHaveLength(0);
});
