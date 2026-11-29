import { test, expect } from "@playwright/test";

test("refresh requests new provider data once; partial success never claims every bank updated", async ({page,request}) => {
  const d = await (await request.post('/api/overview',{data:{source:'demo',persona_id:'maya'}})).json();
  const member = {id:'demo-fixture',name:'Sam',plan:'free',banks:2,asks_used:0,created_at:1};
  d.source = {kind:'account'}; d.member = member;
  await page.addInitScript(()=>localStorage.setItem('plainsight.member','1'));
  await page.route('**/api/me',r=>r.fulfill({json:{user:member,accounts_enabled:true}}));
  await page.route('**/api/me/overview',r=>r.fulfill({json:d}));
  let calls = 0;
  let finish!:()=>void;
  const pending = new Promise<void>(resolve=>{finish=resolve});
  await page.route('**/api/me/sync',async r=>{calls++; expect(r.request().method()).toBe('POST'); await pending; await r.fulfill({json:{...d,institutions:d.institutions.map((i:object,n:number)=>n===0?{...i,stale:{code:'ITEM_LOGIN_REQUIRED'}}:i)}});});
  await page.goto('/');
  const sync = page.getByRole('button',{name:'Check for bank updates'});
  await expect(sync).toBeVisible(); expect(calls).toBe(0);
  await sync.click(); await expect(page.getByRole('button',{name:'Checking…'})).toBeDisabled();
  finish(); await expect(sync).toBeEnabled(); expect(calls).toBe(1);
  await expect(page.getByText('Some banks couldn’t update. Check their connection status.')).toBeVisible();
});

test("a public checkout return flag does not activate Plus",async({page})=>{
  await page.goto('/?demo=maya&billing=success'); await expect(page.getByTestId('home-position')).toBeVisible();
  await expect(page.getByText(/Welcome to Plus|Plus is active on your account/)).toHaveCount(0);
});

test("demo overview never offers a live bank sync",async({page})=>{
  await page.goto('/?demo=maya'); await expect(page.getByTestId('home-position')).toBeVisible();
  await expect(page.getByRole('button',{name:'Check for bank updates'})).toHaveCount(0);
});
