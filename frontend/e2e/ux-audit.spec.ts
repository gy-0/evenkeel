import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

// The layout audit: tests elsewhere check that the right words are on the page; this one checks that nothing
// is physically broken. It walks the landing page and every demo tab, in both languages, on a phone and on a
// desktop, and fails on:
//   - the page scrolling sideways,
//   - any visible element reaching past the right edge of the screen (outside a deliberate horizontal scroller),
//   - text that spills out of its own box or is cut off without an ellipsis,
//   - a landing button that changes width while its action loads (slow network simulated).
// Each run also writes test-results/ux-audit-<viewport>-<lang>.json with every finding, so a person can read
// the list instead of hunting screenshots.

const PAGES = [
  "", "cards",
  "?demo=maya&tab=home", "?demo=maya&tab=money", "?demo=maya&tab=money/accounts", "?demo=maya&tab=money/transactions",
  "?demo=maya&tab=money/bills", "?demo=maya&tab=money/months", "?demo=maya&tab=plan", "?demo=maya&tab=plan/goals",
  "?demo=maya&tab=plan/credit", "?demo=maya&tab=plan/whatif", "?demo=maya&tab=ask", "?demo=maya&tab=settings",
  "?demo=diego&tab=home", "?demo=sam&tab=home",
];
const VIEWPORTS = { phone: { width: 375, height: 812 }, desktop: { width: 1440, height: 900 } };

type Finding = { page: string; kind: string; what: string; detail: string };

/** Runs in the page: returns every layout fault it can see right now. */
async function scan(page: Page): Promise<Omit<Finding, "page">[]> {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const out: { kind: string; what: string; detail: string }[] = [];
    const label = (el: Element) => {
      const cls = (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean).slice(0, 3).join(".");
      const text = (el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 48);
      return `${el.tagName.toLowerCase()}${cls ? "." + cls : ""}${text ? ` “${text}”` : ""}`;
    };
    const sw = document.documentElement.scrollWidth;
    if (sw > vw + 1) out.push({ kind: "page scrolls sideways", what: "document", detail: `${sw}px wide on a ${vw}px screen` });

    // Something an ancestor deliberately scrolls or clips sideways is allowed past the edge.
    const contained = (el: Element) => {
      // Inside any on-screen box that clips or scrolls sideways (a carousel holding its next card off to the
      // right, say), an element past the edge is waiting to be scrolled to, not spilling off the page.
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const o = getComputedStyle(a).overflowX;
        if (o !== "visible" && a.getBoundingClientRect().right <= vw + 1) return true;
      }
      return false;
    };
    const ownText = (el: Element) => [...el.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? "").trim().length > 1);

    const seen = new Set<string>();
    for (const el of document.querySelectorAll("body *")) {
      // Screen-reader-only text is clipped to a pixel on purpose.
      if (el.closest("[aria-hidden='true'], svg, canvas, script, style, .sr-only, [data-audit-skip]")) continue;
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0 || cs.position === "fixed") continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      const key = label(el);
      if (r.right > vw + 1 && !contained(el)) {
        if (!seen.has("edge" + key)) out.push({ kind: "past the screen edge", what: key, detail: `right edge at ${Math.round(r.right)}px (screen ${vw}px)` });
        seen.add("edge" + key);
      }
      if (ownText(el) && el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0 && cs.textOverflow !== "ellipsis" && cs.display !== "inline") {
        const clips = cs.overflowX === "hidden" || cs.overflowX === "clip";
        if (!seen.has("text" + key)) out.push({ kind: clips ? "text cut off" : "text spills out of its box", what: key, detail: `${el.scrollWidth}px of text in ${el.clientWidth}px` });
        seen.add("text" + key);
      }
    }
    return out;
  });
}

for (const [vpName, vp] of Object.entries(VIEWPORTS)) {
  for (const lang of ["en", "zh"] as const) {
    test(`layout audit: ${vpName}, ${lang}`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.setViewportSize(vp);
      const findings: Finding[] = [];
      for (const path of PAGES) {
        const url = (lang === "zh" ? "/zh" : "/") + (path && !path.startsWith("?") ? (lang === "zh" ? "/" : "") + path : path);
        await page.goto(url);
        await page.waitForLoadState("networkidle");
        await page.waitForTimeout(900);   // count-ups and staged reveals settle
        // A demo opens behind a welcome dialog the first time; the audit reads the page under it.
        await page.keyboard.press("Escape").catch(() => {});
        await page.waitForTimeout(200);
        for (const f of await scan(page)) findings.push({ page: url, ...f });
      }

      // Buttons hold their width while the thing they started loads.
      await page.goto(lang === "zh" ? "/zh" : "/");
      await page.waitForLoadState("networkidle");
      await page.route("**/api/overview", async (route) => { await new Promise((r) => setTimeout(r, 1500)); await route.continue(); });
      const hero = page.locator(".hero-copy");
      const buttons = hero.getByRole("button");
      const before = await buttons.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));
      await hero.getByRole("button", { name: lang === "zh" ? "看看演示" : "See a demo" }).click();
      await page.waitForTimeout(250);
      const after = await buttons.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));
      before.forEach((w, i) => {
        if (after[i] !== undefined && Math.abs(after[i] - w) > 4) findings.push({ page: "landing, after tapping the demo", kind: "button changed width while loading", what: `hero button #${i + 1}`, detail: `${w}px → ${after[i]}px` });
      });
      for (const f of await scan(page)) findings.push({ page: "landing, while the demo loads", ...f });

      mkdirSync("test-results", { recursive: true });
      writeFileSync(`test-results/ux-audit-${vpName}-${lang}.json`, JSON.stringify(findings, null, 2));
      expect(findings, findings.map((f) => `${f.page} · ${f.kind} · ${f.what} · ${f.detail}`).join("\n")).toEqual([]);
    });
  }
}
