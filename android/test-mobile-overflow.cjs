require('./trio-harness.cjs').test(async function screens({p,width,go,snap,seed,assert}){
 await snap('first');await seed();await snap('home');
 if(width===360)assert((await p.locator('.primary').first().boundingBox()).y<600);
 for(let i=0;i<3;i++){await go('view:'+i);await snap(['income','deposit','debt'][i]);await go('back')}
 await go('edit:2026-12-18');await snap('panel');
 await p.setViewportSize({width,height:390});await p.locator('[data-balance-channel=bank]').focus();await snap('keyboard');
 await p.evaluate(()=>mobileBack());await p.setViewportSize({width,height:800});
 await go('tab:1');await snap('stats');await snap('statsTop');
 await p.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight));await p.waitForTimeout(50);
 assert(await p.evaluate(()=>document.querySelector('.item:last-child').getBoundingClientRect().bottom<=nav.getBoundingClientRect().top));
 await p.evaluate(()=>scrollTo(0,0));await go('day:2026-12-17');await snap('day');await go('back');
 await go('tab:2');await snap('mine');await snap('mineTop');
 for(const k of ['connection','backup','reminder','updates','notes','about']){await go(k);await snap(k);await go('back')}
 await p.evaluate(()=>{window.syncReady=true;nativeCall=async()=>{throw Error('网络断开')};return syncNow()});
 await snap('offline');await p.evaluate(()=>closeSync());
 await p.selectOption('#theme','dark');await go('tab:0');await snap('dark');
 await p.evaluate(()=>{data.deposits[0].amount=123456789.12;data.dailyBalances[0].amountCents=98765432100;document.documentElement.style.fontSize='135%';render()});
 await snap('large');assert(await p.locator('.quick.stack').count());
 assert.match(await p.innerText('.quick'),/123,456,789.12/);
},[360,320,393,412]);
