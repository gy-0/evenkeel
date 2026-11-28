// A screenshot walk through the whole product for a human to look at ("fresh eyes"). It asserts nothing, so it is a
// QA tool, not a test: run it by hand with `npx playwright test -c scripts/qa`, then open /tmp/plainsight-qa/fresh.
import { test } from "@playwright/test";

const OUT = "/tmp/plainsight-qa/fresh";

test("fresh eyes: full journey", async ({ page }) => {
  const phone = async (name: string, w = 390, h = 844) => { await page.setViewportSize({ width: w, height: h }); };
  const desk = async () => { await page.setViewportSize({ width: 1440, height: 900 }); };

  // 1. landing hero desktop + phone
  await desk();
  await page.goto("/");
  await page.waitForTimeout(1800);
  await page.screenshot({ path: `${OUT}/01-landing-hero-desk.png` });
  await phone();
  await page.goto("/");
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/02-landing-hero-phone.png`, fullPage: false });
  await page.evaluate(() => window.scrollTo(0, 900));
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/03-landing-mid-phone.png` });

  // 2. demo reveal dialog
  await page.goto("/");
  await page.waitForTimeout(800);
  await page.getByText("Maya").first().click();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${OUT}/04-reveal.png` });

  // 3. today
  const close = page.getByRole("button", { name: "See today" });
  if (await close.count()) await close.click();
  await page.waitForTimeout(1400);
  await page.screenshot({ path: `${OUT}/05-today-phone.png` });
  await desk();
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/06-today-desk.png` });

  // 4. money / transactions / bills
  await phone();
  await page.goto("/?demo=maya&tab=money");
  await page.waitForTimeout(1600);
  await page.screenshot({ path: `${OUT}/07-money-phone.png` });
  await page.goto("/?demo=maya&tab=money&view=transactions");
  await page.waitForTimeout(1600);
  await page.screenshot({ path: `${OUT}/08-txns-phone.png` });
  await page.goto("/?demo=maya&tab=money&view=bills");
  await page.waitForTimeout(1600);
  await page.screenshot({ path: `${OUT}/09-bills-phone.png` });

  // 5. plan
  await page.goto("/?demo=maya&tab=plan");
  await page.waitForTimeout(1600);
  await page.screenshot({ path: `${OUT}/10-plan-phone.png` });
  await page.goto("/?demo=maya&tab=plan/whatif");
  await page.waitForTimeout(1600);
  await page.screenshot({ path: `${OUT}/11-whatif-phone.png` });

  // 6. ask empty + a conversation
  await page.goto("/?demo=maya&tab=ask");
  await page.waitForTimeout(1600);
  await page.screenshot({ path: `${OUT}/12-ask-empty-phone.png` });

  // 7. settings + privacy
  await page.goto("/?demo=maya&tab=settings");
  await page.waitForTimeout(1600);
  await page.screenshot({ path: `${OUT}/13-settings-phone.png`, fullPage: false });

  // 8. dark mode
  await page.evaluate(() => localStorage.setItem("plainsight.theme", "dark"));
  await page.goto("/?demo=maya");
  await page.waitForTimeout(1800);
  const close2 = page.getByRole("button", { name: "See today" });
  if (await close2.count()) await close2.click();
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${OUT}/14-today-dark.png` });
});
