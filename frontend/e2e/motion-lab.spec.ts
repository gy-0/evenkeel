import { readFileSync, readdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

type Lab = {
  mode: () => "loading" | "shader" | "static";
  reason: () => string | null;
  stats: () => {
    mode: string; fps: number; frameMs: number; quality: number; dpr: number;
    width: number; height: number; frames: number; dropped: number;
    uiMode: string; progress: number; active: number; lang: string;
  };
  sample: () => { mean: number; variance: number };
  progress: () => number;
  active: () => number;
};

declare global {
  interface Window {
    __motionLab: Lab;
  }
}

const lab = (page: Page) => page.evaluate(() => window.__motionLab.stats());
const sample = (page: Page) => page.evaluate(() => window.__motionLab.sample());
const progress = (page: Page) => page.evaluate(() => window.__motionLab.progress());
const active = (page: Page) => page.evaluate(() => window.__motionLab.active());

async function scrollToAct(page: Page, index: number) {
  await page.evaluate((i) => {
    const deck = document.querySelector(".deck") as HTMLElement;
    const top = deck.getBoundingClientRect().top + window.scrollY + (i / 2) * (deck.offsetHeight - window.innerHeight);
    window.scrollTo(0, top);
  }, index);
  await expect.poll(() => progress(page)).toBeCloseTo(index / 2, 2);
}

test.describe("motion lab", () => {
  test("renders a live shader with no network requests", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await page.goto("/motion-lab.html?stats=1");
    await page.waitForFunction(() => window.__motionLab?.mode() === "shader", undefined, { timeout: 8000 });
    await expect.poll(async () => (await lab(page)).fps, { timeout: 8000 }).toBeGreaterThan(15);

    const stats = await lab(page);
    expect(stats.width).toBeGreaterThan(0);
    expect(stats.height).toBeGreaterThan(0);
    const pixels = await sample(page);
    expect(pixels.variance).toBeGreaterThan(0.0001);

    const external = await page.evaluate(() =>
      performance.getEntriesByType("resource").map((e) => e.name).filter((name) => !name.startsWith(location.origin)),
    );
    expect(external).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("scroll drives the three acts", async ({ page }, testInfo) => {
    await page.goto("/motion-lab.html");
    await page.waitForFunction(() => window.__motionLab?.mode() === "shader", undefined, { timeout: 8000 });
    for (const [index, name] of ["in", "out", "left"].entries()) {
      await scrollToAct(page, index);
      await expect.poll(() => active(page)).toBe(index);
      const pixels = await sample(page);
      expect(pixels.variance, `act ${name} should draw something`).toBeGreaterThan(0.0001);
      await expect(page.locator("#scene-count")).toHaveText(`0${index + 1} / 03`);
      await page.screenshot({ path: testInfo.outputPath(`act-${index}-desktop.png`) });
    }
  });

  test("mobile keeps the stage and never scrolls sideways", async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/motion-lab.html");
    await page.waitForFunction(() => window.__motionLab?.mode() === "shader", undefined, { timeout: 8000 });
    await page.waitForTimeout(500);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await scrollToAct(page, 1);
    const pixels = await sample(page);
    expect(pixels.variance).toBeGreaterThan(0.0001);
    await page.screenshot({ path: testInfo.outputPath("act-1-mobile.png") });
  });

  test("reduced motion uses the still frame", async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await page.goto("/motion-lab.html");
    await page.waitForFunction(() => window.__motionLab?.mode() === "static", undefined, { timeout: 5000 });
    expect(await page.evaluate(() => window.__motionLab.reason())).toBe("reduced-motion");
    expect(await page.evaluate(() => getComputedStyle(document.querySelector("#stage-canvas") as HTMLElement).opacity)).toBe("0");
    expect(await page.evaluate(() => getComputedStyle(document.querySelector("#poster") as HTMLElement).backgroundImage)).toContain("data:image/svg+xml");
    const pixels = await sample(page);
    expect(pixels.variance).toBe(0);
    await context.close();
  });

  test("static mode is bilingual and has no sideways overflow", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/motion-lab.html?static=1&lang=zh");
    await page.waitForFunction(() => window.__motionLab?.mode() === "static", undefined, { timeout: 5000 });
    expect(await page.evaluate(() => window.__motionLab.reason())).toBe("forced");
    await expect(page.locator("#s1-title")).toHaveText("收入是一阵一阵来的。");
    await expect(page.locator("#lang-btn")).toHaveText("EN");
    expect(await page.evaluate(() => document.documentElement.lang)).toBe("zh-CN");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await page.click("#lang-btn");
    await expect(page.locator("#s1-title")).toHaveText("Income arrives in waves.");
  });


  test("low-end devices get the still frame", async ({ browser }) => {
    const context = await browser.newContext();
    await context.addInitScript(() => Object.defineProperty(navigator, "hardwareConcurrency", { get: () => 2 }));
    const page = await context.newPage();
    await page.goto("/motion-lab.html");
    await page.waitForFunction(() => window.__motionLab?.mode() === "static", undefined, { timeout: 5000 });
    expect(await page.evaluate(() => window.__motionLab.reason())).toBe("low-cpu");
    expect(await page.evaluate(() => getComputedStyle(document.querySelector("#stage-canvas") as HTMLElement).opacity)).toBe("0");
    await context.close();
  });

  test("the scene engine ships as one lazy chunk, never in the entry", () => {
    // The landing now uses the theater, so it is in the build, but only as a chunk the landing imports on demand.
    const dir = new URL("../dist/assets/", import.meta.url);
    const hits = readdirSync(dir).filter((name) => {
      if (!name.endsWith(".js")) return false;
      return readFileSync(new URL(name, dir), "utf8").includes("ps-scene");
    });
    expect(hits).toHaveLength(1);
    const entry = readFileSync(new URL("../dist/index.html", import.meta.url), "utf8");
    expect(entry).not.toContain(hits[0]);
  });

  test("stays inside the standalone size and request budget", async () => {
    const html = readFileSync(new URL("../dist/motion-lab.html", import.meta.url), "utf8");
    expect(Buffer.byteLength(html)).toBeLessThan(300 * 1024);
    expect((html.match(/<script/g) ?? []).length).toBe(1);
    expect(html).not.toMatch(/<(script|link|img)[^>]+(src|href)=["']https?:/i);
    expect(html).not.toMatch(/\.mp4|data:video|\.webm/i);
  });
});
