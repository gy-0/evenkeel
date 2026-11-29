// Run with Node after installing frontend dependencies and Playwright Chromium.
const { chromium } = require(require.resolve('playwright', { paths: [require('node:path').resolve(__dirname, '../frontend'), __dirname] }));
const assert = require('node:assert/strict');
const {readFile} = require('node:fs/promises');
// Pass one or more release origins to validate a staged deployment before promotion.
const targets = process.argv.slice(2).filter(arg => !arg.startsWith('--')).map(arg => {
  const u = new URL(arg);
  if (u.protocol !== 'https:' || u.username || u.password || u.origin !== arg) throw Error('Expected a bare HTTPS origin');
  return u.origin;
});
if (!targets.length) targets.push('https://plainsight.gaoyuan.work');
async function run(browser, origin, zh) {
  const width = zh ? 375 : 1440;
  const ctx = await browser.newContext({locale:zh?'zh-CN':'en-US', viewport:{width,height:zh?812:900}, isMobile:zh, hasTouch:zh, serviceWorkers:'block', extraHTTPHeaders:{DNT:'1'}});
  const log = (...args) => console.log(origin, width, ...args);
  await ctx.addInitScript(()=>Object.defineProperty(navigator,'doNotTrack',{get:()=> '1'}));
  await ctx.route('**/*', async route=>{
    const req = route.request(), url = new URL(req.url());
    const same = url.origin === origin;
    const safeGet = req.method() === 'GET' && (!url.pathname.startsWith('/api/') || url.pathname.startsWith('/api/logo/') || ['/api/plaid/status','/api/me','/api/personas','/api/health','/api/config','/api/billing/status'].includes(url.pathname));
    let demoRead = false;
    if(same && req.method()==='POST' && ['/api/overview','/api/month-close','/api/month-close/export'].includes(url.pathname)) {
      const body = req.postDataJSON();
      demoRead = body.persona_id === 'maya' && (url.pathname !== '/api/overview' || body.source === 'demo');
    }
    if(same && (safeGet || demoRead)) return route.continue();
    if(same) log('blocked',req.method(),url.pathname);
    return route.abort();
  });
  const p = await ctx.newPage(); p.setDefaultTimeout(10000);
  p.on('pageerror', err=>log('pageerror',err.name));
  try {
    await p.goto(origin+(zh?'/zh':'/'),{waitUntil:'domcontentloaded'});
    await p.getByRole('button',{name:zh?'看看演示':'See a demo',exact:true}).first().click();
    await p.getByRole('button',{name:zh?'看看今天':'See today',exact:true}).click();
    const recent=p.getByTestId('home-recent'), row=recent.getByRole('listitem').first().getByRole('button');
    await row.waitFor();
    const lines=(await row.innerText()).split('\n');
    await row.click();
    const dlg=p.getByRole('dialog'); await dlg.waitFor();
    const content=await dlg.innerText();
    for(const field of lines.slice(-4,-1)) for(const part of field.split(' · ').slice(-1)) assert.ok(content.includes(part), 'Transaction detail missing '+part);
    log('exact transaction',lines.slice(-4).join(' | '));
    await p.keyboard.press('Escape');
    await p.getByRole('button',{name:zh?/月报|按月回顾/:/^Months/}).first().click();
    const studio=p.getByTestId('monthly-close');
    const select=studio.getByLabel(zh?'对账月份':'Close month');
    await studio.getByRole('table').first().waitFor();
    const months=await select.locator('option').evaluateAll(opts=>opts.map(o=>o.value));
    assert.ok(months.length>1); const ym=months.find(m=>m!==months[0]);
    await Promise.all([p.waitForResponse(r=>new URL(r.url()).pathname==='/api/month-close' && r.request().postDataJSON().month===ym && r.ok()), select.selectOption(ym)]);
    await studio.getByRole('button',{name:zh?'复核明细':'Review entries',exact:true}).click();
    await studio.getByRole('button',{name:zh?'查看导出选项':'View export options',exact:true}).click();
    const [download]=await Promise.all([p.waitForEvent('download'),studio.getByRole('button',{name:zh?'下载示例 ZIP':'Download sample ZIP'}).click()]);
    assert.equal(download.suggestedFilename(),'sample-month-close-'+ym+'.zip');
    const bytes=await readFile(await download.path()); assert.equal(bytes.readUInt32LE(),0x04034b50);
    for(const entry of ['summary.html','ledger.csv','statement-summary.csv','account-activity.csv','README.txt']) assert.ok(bytes.includes(entry),entry);
    log('PASS',ym,bytes.length+' ZIP bytes');
    await p.getByRole('button',{name:zh?/^明细|^交易明细/:/^Transactions/}).first().click();
    await p.getByTestId('txn-summary').waitFor();
    await p.getByRole('button',{name:zh?/月报|按月回顾/:/^Months/}).first().click();
    await select.waitFor();
    const returned = await select.inputValue();
    const step = await studio.locator('[aria-current="step"]').innerText();
    log('return from transactions', returned, step.replace(/\s+/g,' '));
    if (process.argv.includes('--strict-return')) {
      assert.equal(returned, ym, 'Closing month changed across the ledger round trip');
      assert.ok(step.includes(zh?'导出归档':'Export'), 'Closing step changed');
    }
  } catch(e) {log('FAIL',e.message.split('Call log:')[0]);process.exitCode=1;}
  finally {await ctx.close();}
}
(async()=>{const b=await chromium.launch();try {await Promise.all(targets.flatMap(url=>[true,false].map(zh=>run(b,url,zh))));}finally {await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
