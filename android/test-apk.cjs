const fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),{chromium}=require('playwright'),{dest}=require('./trio-harness.cjs');
const jar='D:/Programs/STM32CubeMX/jre/bin/jar.exe';
const apk=path.resolve(process.argv[2] || path.join(dest,'yuliang-android-v5.0.0.apk'));
const dir=fs.mkdtempSync(path.join(require('os').tmpdir(),'yl-verify-'));
require('child_process').execFileSync(jar,['xf',apk,'assets/www'],{cwd:dir,windowsHide:true});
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
 assert.deepEqual(errors,[]);
 console.log('PASS APK assets, isolated app origin, mocked native callbacks, daily entry, reload and cents');
 }finally{await browser.close()}
})();
