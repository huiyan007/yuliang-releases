const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const rules = require('./android/www/payment-rules.js');

assert.deepEqual(rules.parseScreenshot({ paymentLines: [{ text: '¥18.50' }, { text: '商户：瑞幸咖啡' }] }),
  { minor: 1850, merchant: '瑞幸咖啡' });
assert.equal(rules.parseScreenshot({ paymentLines: [{ text: '¥10.00' }, { text: '¥18.50' }] }).minor, null);
console.log('PASS payment screenshot rules: prefill only a unique amount.');

if (process.argv.includes('--ui')) {
  runUi().catch(error => { console.error(error); process.exitCode = 1; });
}

async function runUi() {
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 760 }, isMobile: true, hasTouch: true });
    const errors = [], alerts = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('dialog', async dialog => { alerts.push(dialog.message()); await dialog.accept(); });
    const source = path.join(__dirname, 'android/www');
    await page.route('https://app.yuliang.local/**', route => {
      const name = new URL(route.request().url()).pathname.slice(1);
      const mime = { '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript' }[path.extname(name)];
      return mime && /^[\w.-]+$/.test(name) ? route.fulfill({
        body: fs.readFileSync(path.join(source, name)), contentType: mime + '; charset=utf-8',
      }) : route.abort();
    });
    await page.addInitScript(() => {
      window.AndroidOcr = { pickImage(requestId) { window.mockPickerRequest = requestId; } };
    });
    await page.goto('https://app.yuliang.local/index.html');

    const before=await page.evaluate(()=>JSON.stringify(data));
    for(const index of [0,1,2]){
      await page.locator('#nav button').nth(index).click();
      assert.equal(await page.locator('[data-payment-inbox],#paymentInbox,#paymentReview').count(),0);
    }
    assert.equal(await page.evaluate(()=>JSON.stringify(data)),before);assert.deepEqual(errors,[]);
    console.log('PASS no inbox routes');
  }finally{await browser.close()}
}