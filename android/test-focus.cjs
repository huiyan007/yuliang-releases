const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({channel:process.env.YULIANG_BROWSER||'chrome'});
 try{
 const p=await browser.newPage({viewport:{width:360,height:800},hasTouch:true,isMobile:true});
 p.setDefaultTimeout(3500);
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.clock.setFixedTime(new Date('2026-12-31T12:00:00'));
 await p.addInitScript(()=>window.AndroidBalanceReminder={status:()=>JSON.stringify({enabled:false}),setRecordedDates:()=>true});
 await p.goto(require('url').pathToFileURL(require('path').resolve('android/www/index.html')).href);
 const at=s=>p.locator(s),tap=s=>at(s).tap(),first=at('[data-balance-channel=wechat1]');
 assert.match(await at('.lead').innerText(),/录入今日余额/);
 await p.evaluate(()=>{
   commitFinance({...data,consumptionMonths:[{month:'2026-12',opening:{wechat:null,bank:null,alipay:null,total:6000}}],
    dailyBalances:[{date:'2026-12-30',amountCents:368140,channelCents:{wechat1:38000,wechat2:0,alipay:72040,bank:258100}}]});
 });
 const before=await p.evaluate(()=>JSON.stringify(data));
 const pos=(await at('.lead .primary').boundingBox()).y;
 await tap('.lead .primary');
 assert.equal(await first.inputValue(),'380.00');
 await first.fill('0');await at('[data-balance-channel=bank]').fill('');
 assert.equal(await at('#dailyBalanceTotal').textContent(),'已填 3/4');
 assert(await at('#modalSubmit').isDisabled());await at('[data-balance-channel=bank]').fill('2581');
 assert.equal(await first.inputValue(),'0');
 p.once('dialog',d=>d.dismiss());
 await at('#dailyBalanceDate').fill('2026-11-30');
 assert.equal(await at('#dailyBalanceDate').inputValue(),'2026-12-31');
 p.once('dialog',d=>d.dismiss());
 await p.evaluate(()=>mobileBack());
 assert(await at('#modal').isVisible());
 await p.evaluate(()=>{window.realCommit=commitFinance;commitFinance=()=>false});
 await tap('#modalSubmit');
 assert.match(await at('#dailyBalanceError').innerText(),/失败/);
 assert.equal(await first.inputValue(),'0');
 assert.equal(await p.evaluate(()=>JSON.stringify(data)),before);
 await p.evaluate(()=>{commitFinance=realCommit});
 await first.fill('300');
 await p.setViewportSize({width:360,height:410});
 await first.focus();await p.waitForTimeout(180);
 for(const el of [first,at('#modalSubmit'),at('#dailyBalanceTotal')]){
   const box=await el.boundingBox();assert(box.y>=0&&box.y+box.height<=410,JSON.stringify(box));
 }
 await p.setViewportSize({width:360,height:800});
 await tap('#modalSubmit');
 assert.match(await at('.lead .primary').innerText(),/修改今日余额/);
 assert((await at('.lead .primary').boundingBox()).y<500);
 assert.equal(await p.evaluate(()=>data.dailyBalances.length),2);
 console.log('PASS 0 preserved, partial sum, discard, failure, retry, resized viewport, stable action');

 await p.evaluate(()=>openBalanceReminderDate('2026-11-30'));
 assert.equal(await at('#dailyBalanceDate').inputValue(),'2026-12-31');
 await p.evaluate(()=>mobileBack());
 assert.equal(await p.evaluate(()=>consumptionMonthStats(selectedMonth()).full),null);
 await p.evaluate(()=>{data.consumptionMonths[0].end={date:localDay(),balances:{total:3601.4,wechat:null,bank:null,alipay:null},outgoing:0,sinceMid:false};render()});
 assert.equal(await p.evaluate(()=>consumptionMonthStats(selectedMonth()).full.spent),239860);
 assert.match(await at('.lead').innerText(),/已结算/);
 assert.deepEqual(errors,[]);
 console.log('PASS notification opens today, formal settlement read-only');
 }finally{await browser.close()}
})();