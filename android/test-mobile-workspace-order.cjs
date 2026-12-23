const {test}=require('./trio-harness.cjs');
test(async function navigation({p,go,assert,seed,snap}){
 await seed();
 assert.deepEqual(await p.locator('nav button').allTextContents(),['首页','统计','我的']);
 assert.equal(await p.innerText('nav .active'),'首页');
 await p.evaluate(()=>{data.dailyBalances.unshift(...[400000,399900,375300,375300,370000].map((amountCents,i)=>({amountCents,date:shiftDay(localDay(),i-6)})));localStorage.setItem(KEY,JSON.stringify(data));window.syncReady=true;render()});
 await go('edit:2026-12-18');await p.fill('[data-balance-channel=wechat1]','310.29');await p.click('#modalSubmit');
 assert.deepEqual(await p.locator('.pair b').allTextContents(),['69.71','2,388.31']);
 assert.equal(await p.locator('.short i').count(),5);
 await snap('recorded');
 await go('privacy');await snap('masked');
 for(const key of ['view:0','view:1','view:2','tab:1','tab:2']){
  await go(key);
  assert.doesNotMatch(await p.locator('main').ariaSnapshot(),/42,680|560\.00|69\.71|6,000|3,611|2,388/);
  assert.equal(await p.locator('.plot button').count(),0);
  if(key.startsWith('view'))await go('back');
 }
 await go('privacy');await go('tab:0');assert.equal(await p.innerText('.hero strong'),'3,611.69');
 await go('seven');assert.equal(await p.locator('.item').count(),7);
 await go('range:30');await go('metric:end');await snap('trend');
 assert.equal(await p.locator('.item').count(),30);
 assert.match(await p.innerText('main'),/2026-11-19 至 2026-12-18/);
 await p.fill('#period','2026-11');assert.match(await p.innerText('main'),/2026-11-01 至 2026-11-30/);
 await go('day:2026-11-30');await go('edit:2026-11-30');
 assert.equal(await p.inputValue('#dailyBalanceDate'),'2026-11-30');
 for(const input of await p.locator('[data-balance-channel]').all()){assert.equal(await input.inputValue(),'');await input.fill('0')}
 await p.click('#modalSubmit');assert.equal(await p.evaluate(()=>dailyBalanceFor('2026-11-30').amountCents),0);
 await p.evaluate(()=>mobileBack());assert.equal(await p.inputValue('#period'),'2026-11');
 assert.equal(await p.innerText('nav .active'),'统计');assert.match(await p.innerText('main'),/余额走势/);
 await p.evaluate(()=>mobileBack());assert.equal(await p.innerText('nav .active'),'首页');
 await p.evaluate(()=>{localStorage.setItem(KEY,'{invalid')});await p.reload();assert.match(await p.innerText('main'),/读取失败/);
 await p.evaluate(()=>{window.syncReady=true;return syncNow()});assert.equal(await p.evaluate(()=>localStorage.getItem(KEY)),'{invalid');
});
