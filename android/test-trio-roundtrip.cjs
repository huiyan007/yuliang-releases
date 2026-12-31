const {test,dest}=require('./trio-harness.cjs'),fs=require('fs');
const {boot}=require('./verify-harness.cjs'),{initialize,readDesktopSource,spendingChartLedger}=require('./test-v299-finance.cjs');
const {setup}=require('./test-sync-v14.cjs');
const json=(runtime,expr)=>JSON.parse(runtime.run('JSON.stringify('+expr+')'));
const old=()=>boot({},[...fs.readFileSync(dest+'/../old/android/www/index.html','utf8').matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)[1]);
test(async function roundtrip({p,go,assert,snap}){
 const win=boot({},readDesktopSource()),previous=old(),fresh=boot();
 for(const a of [win,previous,fresh])a.run("Date=class extends Date{constructor(...args){super(...(args.length?args:['2026-12-18T12:00:00']))}static now(){return +new Date()}}");
 initialize(win);
 assert(win.run("saveAccountTransfer({fromAccountId:'A',toAccountId:'B',amount:10,date:'2026-11-20',purpose:'撤销样例'})"));
 assert(win.run("voidAccountTransfer(data.transfers.find(x=>x.purpose==='撤销样例').id)"));
 const raw=json(win,'data');
 raw.reimbursements=[{id:'claim',name:'测试报销',date:'2026-12-02',amount:30000,channel:'wechat',category:'food',included:true,payments:[{date:'2026-12-07',amount:10000,channel:'wechat'},{date:'2026-12-08',amount:5000,channel:'self'},{date:'2027-02-01',amount:15000,channel:'wechat'}]}];
 raw.specialExpenses=[{event:'测试活动',date:'2026-12-06',amount:8000,category:'food',note:'',included:true}];
 raw.dailyBalances.push({date:'2026-12-17',amountCents:35000,channelCents:{wechat1:20000,wechat2:0,alipay:10000,bank:5000}});
 const parse=x=>{win.ctx.payload=x;return json(win,'data=validateLedger(payload)')};
 const source=parse(raw);
 const report={desktop:win.run('APP_VERSION'),paths:['dailyBalances[date=2026-12-18]'],envelope:['revision','updatedUtc','device'],cases:[],readonly:[]};
 const metrics=`({income:cents(monthlyIncomeProgress('2026-12').actual),net:cents(depositTotal()),due:cents(monthlyRepaymentProgress('2026-12').remaining),nov:monthlySpendingDisplay('2026-11').interval?.spent,dec:monthlySpendingDisplay('2026-12').interval?.spent,day:typeof mobileDailySpendingSeries==='function'?mobileDailySpendingSeries('2026-12-18',1)[0].spent:dailySpendingSeries('2026-12-18',1)[0].value})`;
 function compare(name,x){
  const results=[win,previous,fresh].map(a=>{a.ctx.payload=x;a.run('data=validateLedger(payload)');return json(a,metrics)});
  assert.deepEqual(results[0],results[1]);assert.deepEqual(results[1],results[2]);
  report.cases.push({name,windows:results[0],focus:results[1],trio:results[2]});return results[0];
 }
 compare('月中盘点及后续余额',source);
 const categories=Array.from(fresh.run("[...new Set([...Object.keys(expenseCategories),'transfer'])]"));
 const cross=spendingChartLedger(categories);
 const daily=[win,previous,fresh].map((a,i)=>{a.ctx.sample=cross;return json(a,i?"mobileDailySpendingSeries('2027-01-07',30,validateLedger(sample)).map(p=>[p.date,p.spent,p.review])":"dailySpendingSeries('2027-01-07',30,validateLedger(sample)).map(p=>[p.hint,p.value,p.review])")});
 assert.deepEqual(daily[0],daily[1]);assert.deepEqual(daily[1],daily[2]);report.crossMonth=daily[0];
 await p.evaluate(x=>{
  window.syncReady=true;window.mock={cloud:{format:5,revision:'pc1',data:JSON.stringify(x)},baseline:{},puts:[],saves:0,calls:[]};
  const original=save;
  save=()=>{mock.saves++;return original()};
  androidCall=async(route,b)=>{
   if(route==='/baseline')return mock.baseline;
   if(route==='/ack'){mock.baseline=b;return {}}
   if(route==='/backup')return {};
   if(route!=='/request')throw Error(route);
   mock.calls.push(b.method);
   if(b.method==='PROPFIND')return {code:207,body:'<multistatus xmlns="DAV:"><propstat><status>HTTP/1.1 200 OK</status><collection/></propstat></multistatus>'};
   if(b.suffix!=='YuliangFinance/state.json')throw Error('wrong path');
   if(b.method==='GET')return {code:200,body:JSON.stringify(mock.cloud),etag:'"strong"'};
   if(b.method==='PUT'&&b.condition==='"strong"'){mock.cloud=JSON.parse(b.body);mock.puts.push(mock.cloud);return {code:201}}
   throw Error('unexpected request')
  };
  return syncNow();
 },source);
 assert.equal(await p.evaluate(()=>syncConflict?.revision),'pc1');
 assert.equal(await p.evaluate(()=>mock.puts.length),0);
 await snap('conflict');
 await p.evaluate(()=>syncNow('cloud','pc1'));
 assert.deepEqual(await p.evaluate(()=>data),source);
 const audit=()=>p.evaluate(()=>({ledger:JSON.stringify(data),stored:localStorage.getItem(KEY),dirty:syncChanged,status:syncBadge.textContent,baseline:mock.baseline,saves:mock.saves,puts:mock.puts.length,requests:mock.calls.length}));
 for(let i=0;i<3;i++){
  const before=await audit();
  await go('view:'+i);await p.fill('#period','2026-11');
  for(const summary of await p.locator('summary').all())await summary.click();
  if(i===1){
   await p.locator('.account').first().click();
   assert(await p.locator('#accountSheet').isVisible());
   assert.equal(await p.locator('#accountSheet input,#accountSheet button:not([data-go=dismiss])').count(),0);
   await snap('accountHistory');await p.evaluate(()=>mobileBack());
   assert.equal(await p.inputValue('#period'),'2026-11');
  }
  assert.equal(await p.locator('main button:not([data-go=back]):not(.account):not([data-go^="savings-"]),main input:not([type=month])').count(),0);
  await p.evaluate(()=>{edit('debts');openReceiptEditor();openAccountMovement();saveDebtPayment(0);toggleDebtPaid(0);page=6;render();while(document.querySelector("details[open]"))mobileBack();mobileBack()});
  const after=await audit();assert.deepEqual(after,before);
  report.readonly.push({view:i,before,after});
 }
 const draft=await audit();await go('edit:2026-12-18');await p.evaluate(()=>mobileBack());assert.deepEqual(await audit(),draft);
 await p.evaluate(()=>localStorage.setItem('yuliang-auto-sync','true'));
 let pc=structuredClone(source),rev=1;
 async function pull(name){
  pc=parse(pc);const expected=compare(name,pc);
  await p.evaluate(({pc,rev})=>{mock.cloud={format:5,revision:'pc'+rev,data:JSON.stringify(pc)};return syncNow('','',true)},{pc,rev:++rev});
  assert.deepEqual(await p.evaluate(()=>data),pc);
  const values=await p.locator('.quick b').allTextContents();
  for(const [i,v] of [expected.income,expected.net,expected.due].entries()){
   assert.equal(Math.round(Number(values[i].replaceAll(',',''))*100),v);
   await go('view:'+i);assert.equal(await p.innerText('.hero strong'),values[i]);await go('back');
  }
 }
 pc.incomeReceipts.push({id:'pcincome',name:'临时收入',amount:120.05,date:'2026-12-16',received:true,allocations:[]});await pull('电脑新增收入');
 pc.incomeReceipts.at(-1).allocations.push({id:'pcreserve',kind:'repayment',amount:20,name:'预留',holdingAccountId:'B'});await pull('变更预留');
 pc.debts.push({id:'pcdue',name:'还款',amount:85.01,date:'2026-12-21',paid:false});await pull('新增还款');
 const rec=()=>pc.consumptionMonths.find(x=>x.month==='2026-12');
 rec().mid.date='2026-12-17';await pull('同日正式盘点');
 rec().end={date:'2026-12-31',balances:{total:285,wechat:null,alipay:null,bank:null},outgoing:0,sinceMid:false};await pull('月末结算');
 await go('tab:1');assert.match(await p.innerText('main'),/已结算/);await snap('settled');await go('tab:0');
 delete rec().end;delete rec().mid;await pull('撤销后回退');
 await go('edit:2026-12-18');await p.fill('[data-balance-channel=bank]','40.01');
 await p.evaluate(()=>{form.requestSubmit();form.requestSubmit()});
 assert.equal((await audit()).saves,1);
 await p.evaluate(()=>syncNow('','',true));
 const sent=await p.evaluate(()=>mock.puts);assert.equal(sent.length,1);assert.equal(sent[0].format,5);
 const expected=structuredClone(pc);
 expected.dailyBalances.push({date:'2026-12-18',amountCents:34001,channelCents:{wechat1:20000,wechat2:0,alipay:10000,bank:4001}});
 const readback=parse(JSON.parse(sent[0].data));assert.deepEqual(readback,expected);assert.deepEqual(JSON.parse(sent[0].data),expected);
 compare('手机仅录一天后 Windows 回读',readback);
 await p.evaluate(async()=>{await syncNow();await syncNow()});assert.equal((await audit()).puts,1);
 const t=setup(),local=JSON.stringify(expected),base=JSON.stringify(pc);
 for(const patch of ['income','mid','sameDay']){
  const cloud=structuredClone(pc);
  if(patch==='income')cloud.incomeReceipts.at(-1).amount=150;
  if(patch==='mid')cloud.consumptionMonths.at(-1).mid={date:'2026-12-18',balances:{total:312,wechat:null,alipay:null,bank:null},outgoing:0};
  if(patch==='sameDay')cloud.dailyBalances.push({date:'2026-12-18',amountCents:34200});
  t.state.baseline={revision:'a',hash:t.hash(base)};t.state.cloud={revision:'b',format:5,data:JSON.stringify(cloud)};
  assert.equal((await t.sync(local)).status,'conflict');assert.equal(t.state.writes.length,0);
 }
 t.state.cloud={revision:'a',format:5,data:base};t.state.failPut=true;
 await assert.rejects(t.sync(local),/另一台设备更新/);t.state.failPut=false;
 t.a.run("dav=async()=>{throw Error('offline')}");await assert.rejects(t.sync(local),/offline/);
 t.a.run('dav=mockDav');await t.sync(local);assert.equal(t.state.writes.length,1);
 fs.writeFileSync(dest+'/roundtrip.json',JSON.stringify({...report,pc,sent,readback},null,2));
 console.log('PASS complete graph, 3 read-only views, simulated auto pulls, conditional PUT, conflicts, offline retry and Windows readback');
});

