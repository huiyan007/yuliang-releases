const {test,dest}=require('./trio-harness.cjs');
test(async function phone({p,go,seed,assert,width}){
 const shot=name=>p.screenshot({path:dest+'/'+width+'-'+name+'.png'});
 const height=width===360?740:812;
 await p.setViewportSize({width,height});
 const fit=async()=>{const size=await p.evaluate(()=>({page:document.documentElement.scrollHeight,screen:innerHeight,gap:nav.getBoundingClientRect().top-content.lastElementChild.getBoundingClientRect().bottom}));console.log(size);assert.equal(size.page,size.screen);assert(size.gap>=0)};
 await fit();await seed();await fit();
 await p.evaluate(()=>{
 data.dailyBalances.unshift(...[398200,395630,389000,389000,384000,376000].map((amountCents,i)=>({amountCents,date:shiftDay(localDay(),i-7)})));
 data.deposits.push(...['微信','支付宝','银行卡'].map((name,i)=>({name,id:'sample'+i,amount:[1030,275.82,650][i],balanceStartDate:'2026-12-01',repaymentOnly:i===2})));
 data.depositEntries=[{id:'j1',accountId:'sample1',amount:75.82,date:'2026-12-12',direction:1,kind:'manual',purpose:'存入',voided:false}];
 data=validateLedger(data);localStorage.setItem(KEY,JSON.stringify(data));window.syncReady=true;render();
 });
 await go('edit:2026-12-18');await shot('editor');
 const first=p.locator('[data-balance-channel=wechat1]');
 await first.tap();await p.setViewportSize({width,height:435});await p.waitForTimeout(100);await shot('keyboard');
 await first.fill('319.80');await first.press('Enter');assert.equal(await p.evaluate(()=>document.activeElement.dataset.balanceChannel),'wechat2');
 await p.setViewportSize({width,height});await p.click('#modalSubmit');await fit();await shot('home');
 assert.doesNotMatch(await p.innerText('main'),/估算|截至|已结算|盘点/);
 await go('view:1');await shot('accounts');await go('account:2');await shot('sheet');
 assert.match(await p.innerText('#accountSheet'),/75\.82/);
 await p.evaluate(()=>mobileBack());await go('back');
 await go('view:2');await p.locator('summary').first().click();await shot('debt');await go('back');
 await go('tab:2');await p.evaluate(()=>{
 const remote=structuredClone(data);remote.dailyBalances.unshift({date:'2026-12-07',amountCents:215845});remote.dailyBalances.at(-1).channelCents.bank=300000;remote.dailyBalances.at(-1).amountCents+=41900;
 nativeCall=async()=>({status:'conflict',message:'手机与云端有不同版本，请选择保留的账本。首次连接建议使用云端版本。',remoteData:JSON.stringify(remote),revision:'test',updated:'2026-12-18T10:10:00Z'});return syncNow()
 });
 await shot('conflict');
 assert.equal(await p.locator('#syncMessage .diff').count(),2);
 assert(await p.evaluate(()=>Array.from(document.querySelectorAll('.diff dt,.diff b')).every(el=>el.getBoundingClientRect().height<30)));
 await p.click('#syncActions button:last-child');
},[360,393]);
