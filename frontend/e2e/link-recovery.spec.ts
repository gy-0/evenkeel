import {expect, test, type Page, type APIRequestContext} from "@playwright/test";

const key = 'plainsight.link-session.v2';
type Sim = Window & {linkArgs?: {token:string;receivedRedirectUri?:string;onSuccess:(token:string,meta:object)=>void;onExit:(error:null)=>void}};
async function setup(page:Page, request:APIRequestContext, path="/") {
  const d = await (await request.post('/api/overview',{data:{source:'demo',persona_id:'maya'}})).json();
  const member = {id:'member-a', name:'Sam',plan:'free', banks:1, asks_used:0,created_at:1};
  d.member = member; d.source = {kind:'account'};
  d.institutions[0].repair_id='bank1'; d.institutions[0].stale={code:'ITEM_LOGIN_REQUIRED'};
  await page.addInitScript(()=>{
    localStorage.setItem('plainsight.member','1');
    Object.assign(window,{Plaid:{create:(o:Sim['linkArgs'])=>({open:()=>{(window as Sim).linkArgs=o},destroy:()=>{}})}});
  });
  let current = member, verified = 0, minted = 0, newItems = 0;
  await page.route('**/api/me',r=>r.fulfill({json:{user:current, accounts_enabled:true}}));
  await page.route('**/api/me/overview',r=>r.fulfill({json:{...d,member:current}}));
  await page.route('**/api/me/items/bank1/repair',r=>{minted++; return r.fulfill({json:{link_token:'sample-update',proof:'sample-proof',expires_at:Math.floor(Date.now()/1000)+1800}})});
  await page.route('**/api/me/items/bank1/repair/verify',r=>{verified++; expect(r.request().postDataJSON()).toEqual({proof:'sample-proof'}); return r.fulfill({json:{status:'unconfirmed',overview:d}})});
  await page.route('**/api/me/connect', r=>{newItems++;return r.abort()});
  await page.goto(path);
  return {changeUser:()=>{current={...member,id:'another'}}, counts:()=>[minted,verified,newItems]};
}

test('cancel then retry; OAuth return verifies the existing item, never a new connection', async({page,request})=>{
  const flow=await setup(page,request);
  const button=page.getByRole('button',{name:'Reauthorize bank'});
  await button.click(); await page.waitForFunction(()=>!!(window as Sim).linkArgs);
  await page.evaluate(()=> (window as Sim).linkArgs!.onExit(null));
  expect(await page.evaluate(k=>sessionStorage.getItem(k),key)).toBeNull();
  expect(flow.counts()).toEqual([1,0,0]);
  await button.click(); await page.waitForFunction(k=>!!sessionStorage.getItem(k),key);
  await page.goto('/?oauth_state_id=mock-return');
  await page.waitForFunction(()=>!!(window as Sim).linkArgs?.receivedRedirectUri);
  expect(await page.evaluate(()=> (window as Sim).linkArgs!.token)).toBe('sample-update');
  await page.evaluate(()=> (window as Sim).linkArgs!.onSuccess('must-not-exchange',{}));
  await expect(page.getByRole('alert')).toContainText('hasn’t confirmed an update');
  await expect(button).toBeVisible();
  expect(flow.counts()).toEqual([2,1,0]);
  expect(await page.evaluate(k=>sessionStorage.getItem(k),key)).toBeNull();
  expect(await page.evaluate(()=>JSON.stringify(localStorage))).not.toContain('sample-update');
});

test('signing out clears the temporary proof and ignores a delayed SDK callback', async({page,request})=>{
  const flow=await setup(page,request,'/?tab=settings');
  await page.getByRole('button',{name:'Reauthorize bank'}).click();
  await page.waitForFunction(k=>!!sessionStorage.getItem(k),key);
  await page.route('**/api/auth/logout',r=>r.fulfill({json:{ok:true}}));
  await page.getByRole('button',{name:'Sign out',exact:true}).click();
  await page.waitForFunction(k=>!sessionStorage.getItem(k),key);
  await page.evaluate(()=> (window as Sim).linkArgs!.onSuccess('must-not-exchange',{}));
  expect(flow.counts()).toEqual([1,0,0]);
});

test('a cold callback for a different member never reopens Link', async({page,request})=>{
  const flow=await setup(page,request);
  await page.getByRole('button',{name:'Reauthorize bank'}).click(); await page.waitForFunction(k=>!!sessionStorage.getItem(k),key);
  flow.changeUser(); await page.goto('/?oauth_state_id=other-account');
  await expect(page.getByRole('alert')).toContainText('expired');
  expect(await page.evaluate(()=> !!(window as Sim).linkArgs)).toBe(false);
  expect(await page.evaluate(k=>sessionStorage.getItem(k),key)).toBeNull();
  expect(flow.counts()).toEqual([1,0,0]);
});
