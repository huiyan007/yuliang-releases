const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),{chromium}=require('playwright');
const dest=path.resolve(__dirname,'../../三栏交付/v5.0.0');fs.mkdirSync(dest,{recursive:true});
const url=require('url').pathToFileURL(path.resolve(__dirname,'android/www/index.html')).href;
async function test(fn,widths=[360]){
 const b=await chromium.launch({channel:'chrome'});
 try{for(const width of widths){
 const height=width===320?600:800;
 const p=await b.newPage({viewport:{width,height},isMobile:true,hasTouch:true});
 p.setDefaultTimeout(3000);
 const errors=[];p.on('pageerror',e=>errors.push(e.stack));
 await p.clock.setFixedTime(new Date('2026-12-18T12:00:00'));
 await p.addInitScript(()=>{localStorage.setItem('yuliang-android-view-v1','4/2025-01');window.AndroidBalanceReminder={status:()=>JSON.stringify({enabled:true,allowed:true,time:'22:00'}),setRecordedDates:()=>true}});
 await p.goto(url+'#edit/debts');
 const go=k=>p.locator('[data-go="'+k+'"]').first().click();
 const snap=async name=>{
 assert.deepEqual(errors,[]);
 const dims=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);
 assert.equal(dims[0],dims[1],name+' '+dims);
 await p.screenshot({path:path.join(dest,'after'+width+'-'+name+'.png'),fullPage:!['panel','keyboard','statsTop','mineTop','trend','settled'].includes(name)});
 };
 const seed=()=>p.evaluate(()=>{
 data.consumptionMonths=[{month:'2026-12',opening:{wechat:null,bank:null,alipay:null,total:6000}}];
 data.dailyBalances=[{date:'2026-12-17',amountCents:368140,channelCents:{wechat1:38000,wechat2:0,alipay:72040,bank:258100}}];
 data.incomes=[{id:'a',name:'工资',day:20,amount:6000}];
 data.debts=[{id:'b',name:'信用卡',date:localDay(),amount:560,paid:false}];
 data.deposits=[{id:'c',name:'储蓄卡',amount:42680,balanceStartDate:'2026-12-01'}];
 data=validateLedger(data);localStorage.setItem(KEY,JSON.stringify(data));render();
 });
 try{await fn({p,width,go,snap,seed,assert});assert.deepEqual(errors,[]);console.log('PASS',width,fn.name)}
 catch(e){console.error(errors,await p.locator('body').innerText());throw e}
 finally{await p.close()}
 }}finally{await b.close()}
}
module.exports={test,dest}
