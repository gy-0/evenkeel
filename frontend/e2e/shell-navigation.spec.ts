import {test, expect} from '@playwright/test';

test('skip link bypasses sidebar without losing the close deep link',async({page})=>{
 await page.goto('/?demo=maya&tab=money/months#close');
 const skip=page.getByRole('link',{name:'Skip to main content'});
 await skip.focus(); await expect(skip).toBeVisible(); await page.keyboard.press('Enter');
 await expect(page.getByRole('main')).toBeFocused(); await expect(page).toHaveURL(/#close$/);
});

test('narrow phone reveals active subsection and preserves full touch target',async({page})=>{
 await page.setViewportSize({width:320,height:720}); await page.emulateMedia({reducedMotion:'reduce'});
 await page.goto('/?demo=maya&tab=money/months');
 const b=page.locator('main nav button[aria-current=page]').first();
 await expect(b).toHaveText(/Months/);
 await expect.poll(async()=>{const r=await b.boundingBox();return !!r && r.height>=44 && r.x>=0 && r.x+r.width<=320;}).toBe(true);
});
