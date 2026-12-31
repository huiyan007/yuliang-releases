const fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),{chromium}=require('playwright'),{dest}=require('./trio-harness.cjs');
const jar='D:/Programs/STM32CubeMX/jre/bin/jar.exe';
const apk=path.resolve(process.argv[2] || path.join(dest,'yuliang-android-v5.0.4.apk'));
const dir=fs.mkdtempSync(path.join(require('os').tmpdir(),'yl-verify-'));
require('child_process').execFileSync(jar,['xf',apk,'assets/www'],{cwd:dir,windowsHide:true});

async function verifyBrandIcons(p) {
 const names=['中国农业银行','工行','邮储银行','支付宝荷包','微信钱包','中行','建行','招行','交行','中信银行','光大银行',
  '民生银行','平安银行','上海浦东发展银行','兴业银行','华夏银行','广发银行','北京银行','上海银行','郑州银行','网商银行','现金'];
 const keys=['abc','icbc','psbc','alipay','wechat','boc','ccb','cmb','comm','citic','ceb','cmbc','spabank','spdb','cib','hxb',
  'gdb','bob','bosc','zzbank','mybank'];
 const file=key=>'brand-'+key+'.svg';
 const images=locator=>locator.evaluateAll(nodes=>Promise.all(nodes.map(async img=>{
  await img.decode();return img.naturalWidth>0&&img.getAttribute('src');
 })));
 assert(await p.evaluate(labels=>commitFinance({
  ...data,
  deposits:labels.map((name,index)=>({id:'brand-'+index,name,amount:100,balanceStartDate:'2026-12-01',
   ...(index===0?{dailySpendingCard:true}:{})})),
  debts:[
   {id:'jd-test',name:'京东白条',date:'2026-12-18',amount:20,paid:false},
   {id:'huabei-test',name:'支付宝花呗',date:'2026-12-18',amount:30,paid:false},
  ],
 }),names));
 await p.locator('[data-go="view:1"]').click();
 assert.deepEqual(await images(p.locator('.account img')),keys.map(file));
 assert.equal(await p.locator('.account').filter({hasText:'现金'}).locator('.channel.card svg').count(),1);
 for(const width of [320,360,393]){
  await p.setViewportSize({width,height:800});
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`Account list overflow at ${width}px`);
 }
 await p.screenshot({path:dest+'/brand-accounts.png'});
 await p.locator('.account').filter({hasText:'中国农业银行'}).click();
 assert.deepEqual(await images(p.locator('#accountSheet header img')),[file('abc')]);
 await p.locator('#accountSheet [data-go=dismiss]').click();
 await p.locator('[data-go=back]').click();
 await p.locator('[data-go="view:2"]').click();
 for(const [label,key] of [['京东白条','jd'],['支付宝花呗','huabei']]){
  const row=p.locator('main .row:visible').filter({hasText:label}).first();
  assert.deepEqual(await images(row.locator('img')),[file(key)]);
 }
 await p.locator('[data-go=back]').click();
 await p.click('.lead .primary');
 assert.deepEqual(await images(p.locator('#dailyBalanceEditor img')),['wechat','wechat','alipay','abc'].map(file));
 await p.screenshot({path:dest+'/brand-balance.png'});
 await p.evaluate(()=>mobileBack());
 await p.locator('.lead [data-go="day:2026-12-18"]').click();
 assert.deepEqual(await images(p.locator('main .channel img')),['wechat','wechat','alipay','abc'].map(file));
 console.log('PASS offline SVGs for bank aliases, account details, repayment brands and linked-card balances at 320/360/393 px');
}

(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
 const p=await browser.newPage({viewport:{width:360,height:800},isMobile:true,hasTouch:true});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',route=>{
  const u=new URL(route.request().url()),f=path.join(dir,'assets/www',u.pathname.slice(1));
  if(u.host!=='app.yuliang.local'||!fs.existsSync(f))return route.abort();
  return route.fulfill({path:f});
 });
 await p.addInitScript(()=>{
  window.AndroidAppearance={setDark(){},setBalanceEditorOpen(open){window.editorOpen=open},isSystemDark:()=>false};
  window.AndroidSync={call:(id,route)=>queueMicrotask(()=>mobileNativeResult(id,route==='/config'?{hasPassword:false}:{status:'error',message:'禁用网络'}))};
  window.AndroidBalanceReminder={setRecordedDates:()=>true,status:()=>JSON.stringify({time:'21:00',enabled:true,allowed:true})};
 });
 await p.clock.setFixedTime(new Date('2026-12-18T12:00:00'));
 await p.goto('https://app.yuliang.local/index.html');
 assert.deepEqual(await p.locator('nav button').allTextContents(),['首页','统计','我的']);
 await p.click('.lead .primary',{timeout:2500});
 assert.equal(await p.innerText('#dailySpendingEstimate'),'填写后预估');
 assert.deepEqual(await p.evaluate(()=>[...fields.querySelectorAll('img')].map(i=>!!i.naturalWidth)),[true,true,true]);
 assert(await p.evaluate(()=>window.editorOpen));
 assert(await p.evaluate(()=>!fields.querySelector('input[type=text]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}))));
 for(const i of await p.locator('[data-balance-channel]').all())await i.fill('10.01');
 await p.click('#modalSubmit');assert.equal(await p.innerText('.hero strong'),'40.04');
 await p.waitForFunction(()=>window.editorOpen===false);
 await p.click('[data-go="day:2026-12-18"]');
 assert.equal(await p.locator('main .channel').count(),4);
 await p.screenshot({path:dest+'/channels.png'});
 await p.click('[data-go=back]');
 await p.click('.lead .primary');
 const first=p.locator('[data-balance-channel=wechat1]');await first.tap();
 assert(await first.evaluate(x=>x.selectionStart===0&&x.selectionEnd===x.value.length));
 await p.evaluate(()=>mobileBack());
 await p.screenshot({path:dest+'/apk-browser.png'});
 await p.reload();assert.equal(await p.innerText('.hero strong'),'40.04');
 await verifyBrandIcons(p);
 await p.locator('[data-go=back]').click();
 await p.locator('#nav [data-go="tab:1"]').click();
 await p.locator('.spending-shortcuts [data-go=refunds]').click();
 await p.locator('[data-go=refund-new]').click();
 await p.fill('input[name=amount]','3.01');
 await p.click('#modalSubmit');
 assert.equal(await p.evaluate(()=>data.purchaseRefunds[0].amount),301);
 await p.reload();
 assert.equal(await p.evaluate(()=>data.purchaseRefunds[0].amount),301);
 await p.locator('#nav [data-go="tab:1"]').click();
 await p.locator('[data-go="analysis:progress"]').click();
 await p.locator('[data-go="data-check"]').click();
 assert.equal(await p.locator('main h2').innerText(),'数据检查');
 await p.locator('[data-go=back]').click();
 await p.locator('#nav [data-go="tab:0"]').click();
 await p.locator('[data-go="view:1"]').click();
 await p.locator('[data-go="savings-point:2026-12-18"]').click();
 assert.equal(await p.locator('main h2').innerText(),'净存款变化');
 assert.deepEqual(errors,[]);
 console.log('PASS APK assets, mocked native callbacks, draft estimate, refund entry, data check, savings attribution and reload');
 }finally{await browser.close()}
})();
