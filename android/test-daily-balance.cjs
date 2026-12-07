const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function verifyDailyBalance() {
  const browser = await chromium.launch({ channel: process.env.YULIANG_BROWSER || 'chrome' });
  try {
    const tab = await browser.newPage({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });
    const url = pathToFileURL(path.join(__dirname, 'android/www/index.html')).href;
    await tab.goto(url);
    const today = await tab.evaluate(() => localDay());
    const older = await tab.evaluate(() => shiftDay(localDay(), -2));
    const save = async (date, amount) => {
      await tab.locator('#dailyBalanceDate').fill(date);
      await tab.locator('#dailyBalanceAmount').fill(amount);
      await tab.getByRole('button', { name: '保存余额', exact: true }).click();
      await tab.locator('#modal').waitFor({ state: 'hidden' });
    };
    await tab.locator('#content').getByText('今日余额待录').waitFor();
    await tab.evaluate(() => openDailyBalanceLog());
    assert.equal(await tab.locator('#dailyBalanceDate').inputValue(), today);
    await save(today, '500');
    assert.equal(await tab.locator('#content').getByText('今日余额待录').count(), 0);
    await tab.evaluate(() => openDailyBalanceLog());
    await save(today, '510');
    await tab.evaluate(() => openDailyBalanceLog());
    await save(older, '490');
    await tab.reload();
    assert.deepEqual(await tab.evaluate(() => data.dailyBalances), [
      { date: older, amountCents: 49000 }, { date: today, amountCents: 51000 },
    ]);
    assert.equal(await tab.evaluate(() => (data.consumptionMonths || []).length), 0);
    await tab.evaluate(() => { page = 2; render(); });
    await tab.getByRole('button', { name: '余额走势', exact: true }).tap();
    assert.equal(await tab.getByRole('button', { name: '近 7 天', exact: true }).getAttribute('aria-pressed'), 'true');
    const chart = tab.locator('.analysis-balance-content');
    const point = chart.locator('.annual-trend-hit').last();
    await point.tap();
    assert.match(await chart.locator('.annual-trend-tooltip').innerText(), /510/);
    const tip = chart.locator('.annual-trend-tooltip');
    await tip.waitFor({ state: 'hidden', timeout: 2500 });
    await point.dispatchEvent('pointermove', { pointerType: 'touch', buttons: 1 });
    await tip.waitFor({ state: 'visible' });
    await point.dispatchEvent('pointercancel', { pointerType: 'touch' });
    assert.equal(await tip.isVisible(), false);
    await tab.getByRole('button', { name: '近 30 天', exact: true }).tap();
    assert.equal(await tab.getByRole('button', { name: '近 30 天', exact: true }).getAttribute('aria-pressed'), 'true');

    await tab.evaluate(() => openConsumptionEditor('mid', false, 'daily'));
    await tab.locator('#consumeDate').fill(today);
    await tab.locator('#dailyBalanceCarry button').click();
    assert.equal(await tab.locator('#consume-total').inputValue(), '510');
    await tab.locator('#consumeDate').fill(older);
    assert.equal(await tab.locator('#consume-total').inputValue(), '');
    assert.equal(await tab.evaluate(() => (data.consumptionMonths || []).length), 0);
    console.log('PASS daily balance entry, correction, reload, touch chart and checkpoint carry');
  } finally {
    await browser.close();
  }
}

verifyDailyBalance().catch(error => { console.error(error); process.exitCode = 1; });
